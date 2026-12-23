// ══════════════════════════════════════════════════════════════
// Paiement des documents financiers (DEVIS / FACTURES) : confirmation
// côté serveur unique, partagée par :
//   - POST /api/documents/confirm-payment  (portail public /portail/[id])
//   - POST /api/client/payment/confirm     (panel client /client/payer/[id])
//   - /api/webhooks/kkiapay                (filet de sécurité serveur)
// Garanties : vérification de la transaction chez le provider, contrôle du
// montant, garde atomique anti-double-traitement, alerte email équipe +
// reçu de paiement client envoyés UNE seule fois (par le chemin qui gagne
// la transition impayé → payé).
// ══════════════════════════════════════════════════════════════

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { sendEmail, getEmailConfig } from '@/lib/email'
import { toXOFStrict } from '@/lib/server-rates'
import { insertOnce, logWebhookFailure } from '@/lib/payment-integrity'
import { generateInvoicePdf, InvoicePdfItem } from './invoice-pdf-generator'
import { nextDocumentNumber } from './document-numbering'
import { detaillerMoyenPaiement } from '@/lib/moyen-paiement-detail'
import { typeEncaissement } from '@/lib/moyen-paiement-libelle'
import { usagesTransaction, couvreDuXof } from '@/lib/mobile-paiement'

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
)

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.retourgagnantbenin.bj'

const STAFF_RECIPIENTS = [
    'kevinrtgagnant@gmail.com',
    'pdg.retourgagnantbenin@gmail.com',
    'ornelmitchai6@gmail.com',
    'jeanbaptiste01rgb@gmail.com',
    'michael29.rgb@gmail.com',
]

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const frDate = () => new Date().toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Porto-Novo' })

interface DocRow {
    id: string
    client_id?: string | null
    type: string            // 'devis' | 'facture'
    numero?: string | null
    total: number
    currency: string
    status: string
    client_nom?: string | null
    client_prenom?: string | null
    client_email?: string | null
    client_phone?: string | null
    client_adresse?: string | null
    items?: any[] | null
    sous_total?: number | null
    total_tva?: number | null
    remise?: number | null
    notes?: string | null
    paid_at?: string | null
}

/* ── Vérifications provider (montants en XOF côté passerelles africaines) ── */
async function loadSettings(keys: string[]): Promise<Record<string, string>> {
    const { data } = await supabase.from('settings').select('key, value').in('key', keys)
    const m: Record<string, string> = {}
    for (const s of data || []) m[s.key] = s.value
    return m
}

async function verifyKkiapay(txId: string): Promise<{ ok: boolean; amount?: number; reason?: string }> {
    const sm = await loadSettings(['kkiapay_public_key', 'kkiapay_private_key', 'kkiapay_secret_key', 'kkiapay_sandbox', 'kkiapay_sandbox_public_key', 'kkiapay_sandbox_private_key'])
    const sandbox = sm.kkiapay_sandbox === 'true'
    const base = sandbox ? 'https://api-sandbox.kkiapay.me' : 'https://api.kkiapay.me'
    try {
        const res = await fetch(`${base}/api/v1/transactions/status`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': sandbox ? (sm.kkiapay_sandbox_public_key || sm.kkiapay_public_key || '') : (sm.kkiapay_public_key || ''),
                'x-private-key': sandbox ? (sm.kkiapay_sandbox_private_key || sm.kkiapay_private_key || '') : (sm.kkiapay_private_key || ''),
                'x-secret-key': sm.kkiapay_secret_key || '',
            },
            body: JSON.stringify({ transactionId: txId }),
        })
        const data = await res.json()
        return data?.status === 'SUCCESS'
            ? { ok: true, amount: data?.amount }
            : { ok: false, reason: data?.status || undefined }
    } catch (e) {
        // Sans `reason` : prestataire injoignable (502), jamais un statut d'attente.
        console.error('[DOC-PAYMENT] Kkiapay injoignable :', e instanceof Error ? e.message : e)
        return { ok: false }
    }
}

export async function verifyFedapay(txId: string): Promise<{ ok: boolean; amount?: number; reason?: string }> {
    const sm = await loadSettings(['fedapay_secret_key', 'fedapay_sandbox'])
    const base = sm.fedapay_sandbox === 'true' ? 'https://sandbox-api.fedapay.com' : 'https://api.fedapay.com'
    try {
        const res = await fetch(`${base}/v1/transactions/${encodeURIComponent(txId)}`, {
            headers: { Authorization: `Bearer ${sm.fedapay_secret_key || ''}` },
        })
        const data = await res.json()
        const tx = data?.['v1/transaction'] || data?.transaction || data
        return tx?.status === 'approved' || tx?.status === 'transferred'
            ? { ok: true, amount: Number(tx?.amount) }
            : { ok: false, reason: tx?.status || undefined }
    } catch (e) {
        console.error('[DOC-PAYMENT] FedaPay injoignable :', e instanceof Error ? e.message : e)
        return { ok: false }
    }
}

/* Échecs définitifs des prestataires (mêmes listes que /api/checkout/verify). */
const REFUS_DEFINITIFS = new Set(['FAILED', 'declined', 'canceled', 'refunded'])

/**
 * Transaction non confirmée, même contrat que /api/checkout/verify : refus
 * de l'opérateur 400 PAIEMENT_REFUSE ; autre statut rendu (Mobile Money en
 * cours) 202 { pending } ; aucun statut (prestataire muet) 502, à reprendre.
 */
export function nonConfirme(reason: string | undefined): ResultatPaiementDocument {
    if (reason && REFUS_DEFINITIFS.has(reason)) {
        return { success: false, status: 400, code: 'PAIEMENT_REFUSE', error: `Paiement refusé par l’opérateur (${reason}).` }
    }
    if (reason) return { success: false, status: 202, pending: true, error: `Paiement en attente de confirmation (${reason}).` }
    return { success: false, status: 502, error: 'Le prestataire n’a pas répondu : vérification à reprendre.' }
}

/**
 * Reste dû d'un devis ou d'une facture, en XOF : total converti (table
 * currencies) moins les encaissements inscrits (paiements_manuels). Calcul
 * unique : montant demandé par l'app (lib/mobile-document-actions) et montant
 * exigé par confirmDocumentPayment. `null` : taux ou encaissements illisibles,
 * aucun montant fiable. `resteDevise` : le même reste dans la devise du document
 * (Stripe encaisse dans celle-ci).
 */
export async function resteDuDocument(
    db: SupabaseClient,
    doc: { id: string; total: number; currency: string | null; status: string },
): Promise<{ totalXOF: number; dejaPayeXOF: number; resteXOF: number; resteDevise: number } | null> {
    const totalXOF = await toXOFStrict(Number(doc.total) || 0, doc.currency)
    if (totalXOF === null) return null
    const { data, error } = await db.from('paiements_manuels').select('montant').eq('document_id', doc.id)
    if (error) return null
    const dejaPayeXOF = (data || []).reduce((a, p) => a + (Number(p.montant) || 0), 0)
    const resteXOF = doc.status === 'paye' ? 0 : Math.max(0, Math.round(totalXOF - dejaPayeXOF))
    return { totalXOF, dejaPayeXOF, resteXOF, resteDevise: totalXOF > 0 ? Number(doc.total) * resteXOF / totalXOF : 0 }
}

/* ── Emails ────────────────────────────────────────────────────── */
async function sendDocPaymentEmails(doc: DocRow, provider: string, txId: string): Promise<void> {
    const typeLabel = doc.type === 'devis' ? 'Devis' : 'Facture'
    const clientName = `${doc.client_prenom || ''} ${doc.client_nom || ''}`.trim() || doc.client_email || 'Client'
    const numero = doc.numero || doc.id.slice(0, 8).toUpperCase()

    // 1. Alerte équipe
    try {
        const config = await getEmailConfig()
        const recipients = [...new Set([...STAFF_RECIPIENTS, ...(config.adminEmail ? [config.adminEmail] : [])])]
        await sendEmail({
            to: recipients.join(', '),
            subject: `Paiement reçu : ${typeLabel} ${numero} : ${clientName} (${doc.total} ${doc.currency})`,
            html: `
            <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;background:#fff;border:1px solid #eef2f1;border-radius:14px;overflow:hidden">
              <div style="height:5px;background:linear-gradient(90deg,#008751 0 33%,#FCD116 33% 66%,#E8112D 66% 100%)"></div>
              <div style="padding:26px 28px">
                <p style="margin:0 0 4px;color:#047857;font-size:13px;font-weight:800">Retour Gagnant Bénin : Alerte Paiement</p>
                <h1 style="margin:0 0 6px;color:#1B2A4A;font-size:20px;font-weight:800">Paiement reçu : ${typeLabel} ${esc(numero)}</h1>
                <p style="margin:0 0 18px;color:#8B94A6;font-size:13px">${esc(frDate())}</p>
                <div style="background:#F4FAF6;border:1px solid rgba(0,135,81,0.2);border-radius:10px;padding:16px 18px;text-align:center;margin:0 0 18px">
                  <p style="margin:0;font-size:11px;font-weight:800;color:#047857;text-transform:uppercase;letter-spacing:.15em">Montant encaissé</p>
                  <p style="margin:6px 0 0;font-size:30px;font-weight:900;color:#008751">${esc(doc.total)} ${esc(doc.currency)}</p>
                  <p style="margin:4px 0 0;font-size:12px;color:#8B94A6">via ${esc(provider)} : Réf. <span style="font-family:monospace">${esc(txId)}</span></p>
                </div>
                <table style="width:100%;border-collapse:collapse;background:#F8FAF9;border-radius:10px;overflow:hidden;margin:0 0 20px">
                  <tr><td style="padding:9px 14px;color:#8B94A6;font-size:12px;width:150px">Client</td><td style="padding:9px 14px;color:#1B2A4A;font-size:13px;font-weight:700">${esc(clientName)}</td></tr>
                  ${doc.client_email ? `<tr><td style="padding:9px 14px;color:#8B94A6;font-size:12px">Email</td><td style="padding:9px 14px;color:#1B2A4A;font-size:13px">${esc(doc.client_email)}</td></tr>` : ''}
                  <tr><td style="padding:9px 14px;color:#8B94A6;font-size:12px">Document</td><td style="padding:9px 14px;color:#1B2A4A;font-size:13px;font-weight:700">${typeLabel} ${esc(numero)}</td></tr>
                </table>
                <a href="${SITE}/admin/facturation" style="display:inline-block;background:#10B981;color:#fff;text-decoration:none;padding:12px 24px;border-radius:10px;font-weight:800;font-size:13px">Ouvrir la facturation</a>
                <p style="margin:18px 0 0;color:#9aa5b1;font-size:11px;text-align:center">Notification automatique : Retour Gagnant Bénin</p>
              </div>
            </div>`,
            context: 'doc_payment_alert',
            relatedId: doc.id,
        })
    } catch (e) {
        console.error('[DOC-PAYMENT] alerte staff échouée (non bloquant):', e instanceof Error ? e.message : e)
    }

    // 2. Reçu client
    if (doc.client_email) {
        try {
            /* Paraphe du client : la facture du site l'appose dans « Bon pour
               accord », le PDF envoyé par email doit porter le même. La
               préférence `never` reste respectée — un client peut refuser que
               sa signature soit apposée sans confirmation. */
            let paraphe: string | undefined
            if (doc.client_id) {
                const { data: sig } = await supabase
                    .from('client_signatures')
                    .select('signature_data, auto_sign')
                    .eq('client_id', doc.client_id)
                    .maybeSingle()
                if (sig?.signature_data && sig.auto_sign !== 'never') paraphe = sig.signature_data
            }

            // Générer le PDF en PJ
            let pdfBase64 = ''
            try {
                const isXof = doc.currency === 'XOF' || doc.currency === 'FCFA'
                const pdfItems: InvoicePdfItem[] = (doc.items || []).map((it: any) => ({
                    description: it.description || '',
                    quantity: Number(it.quantity) || 1,
                    unit_price: Number(it.unit_price) || 0,
                    tva: Number(it.tva) || 18
                }))

                const finalSousTotal = isXof ? Math.round(Number(doc.sous_total) || 0) : Math.round((Number(doc.sous_total) || 0) * 100) / 100
                const finalTotal = isXof ? Math.round(Number(doc.total) || 0) : Math.round((Number(doc.total) || 0) * 100) / 100
                // TVA = TTC − (HT − remise) ; l'ancien « TTC − HT » devenait NÉGATIF dès qu'une remise existait.
                const finalRemise = isXof ? Math.round(Number(doc.remise) || 0) : Math.round((Number(doc.remise) || 0) * 100) / 100
                const finalTva = Math.max(0, finalTotal - (finalSousTotal - finalRemise))

                pdfBase64 = generateInvoicePdf({
                    invoiceRef: numero,
                    date: new Date().toLocaleDateString('fr-FR', {
                        year: 'numeric', month: 'long', day: 'numeric'
                    }),
                    paidAt: doc.paid_at || new Date().toISOString(),
                    isPaid: true,
                    clientName: `${doc.client_prenom || ''} ${doc.client_nom || ''}`.trim() || 'Client',
                    clientEmail: doc.client_email || undefined,
                    clientPhone: doc.client_phone || undefined,
                    clientAddress: doc.client_adresse || undefined,
                    items: pdfItems,
                    currency: doc.currency || 'XOF',
                    sous_total: finalSousTotal,
                    total_tva: finalTva,
                    remise: isXof ? Math.round(Number(doc.remise) || 0) : Math.round((Number(doc.remise) || 0) * 100) / 100,
                    total: finalTotal,
                    notes: doc.notes || `Paiement en ligne via ${provider}\nTransaction: ${txId}`,
                    conditions: 'Paiement effectué en ligne.',
                    isManual: true,
                    statut: 'paye',
                    paymentMethod: (await detaillerMoyenPaiement(provider, txId)) || provider || undefined,
                    clientSignatureDataUrl: paraphe,
                })
            } catch (pdfErr) {
                console.error('[sendDocPaymentEmails] PDF Generation failed:', pdfErr)
            }

            await sendEmail({
                to: doc.client_email,
                subject: `Reçu de paiement : ${typeLabel} ${numero} : ${doc.total} ${doc.currency}`,
                html: `
                <div style="font-family:'Segoe UI',Helvetica,Arial,sans-serif;max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;">
                    <div style="background:linear-gradient(135deg,#006b40,#008751);padding:28px 40px;text-align:center;">
                        <img src="${SITE}/logo.jpg" alt="Retour Gagnant Bénin" width="60" height="60" style="border-radius:14px;object-fit:cover;border:3px solid rgba(255,255,255,0.4);margin-bottom:12px;" />
                        <h1 style="color:#fff;font-size:20px;font-weight:700;margin:0;letter-spacing:0.5px;">Retour Gagnant Bénin</h1>
                        <p style="color:#FCD116;font-size:11px;text-transform:uppercase;letter-spacing:3px;margin:6px 0 0;font-weight:600;">Reçu de paiement</p>
                    </div>
                    <div style="background:#f0fdf6;padding:16px 40px;border-bottom:1px solid #e5e7eb;text-align:center;">
                        <p style="margin:0;font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:1px;">${typeLabel} N°</p>
                        <p style="margin:4px 0 0;font-size:22px;font-weight:800;color:#008751;font-family:monospace;letter-spacing:2px;">${esc(numero)}</p>
                    </div>
                    <div style="padding:32px 40px;color:#1f2937;font-size:15px;line-height:1.8;">
                        <p>Cher(e) ${esc(clientName)},</p>
                        <p>Nous accusons réception de votre paiement. Votre facture acquittée est disponible en pièce jointe à cet email.</p>
                        <table style="width:100%;border-collapse:collapse;margin:22px 0;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
                            <tr style="background:#f9fafb;"><td style="padding:12px 16px;color:#6b7280;font-size:13px;width:180px;">Montant réglé</td><td style="padding:12px 16px;color:#008751;font-size:18px;font-weight:800;">${esc(doc.total)} ${esc(doc.currency)}</td></tr>
                            <tr><td style="padding:12px 16px;color:#6b7280;font-size:13px;">Document</td><td style="padding:12px 16px;color:#1f2937;font-size:14px;">${typeLabel} ${esc(numero)}</td></tr>
                            <tr style="background:#f9fafb;"><td style="padding:12px 16px;color:#6b7280;font-size:13px;">Moyen de paiement</td><td style="padding:12px 16px;color:#1f2937;font-size:14px;text-transform:capitalize;">${esc(provider)}</td></tr>
                            <tr><td style="padding:12px 16px;color:#6b7280;font-size:13px;">Réf. transaction</td><td style="padding:12px 16px;color:#1f2937;font-size:13px;font-family:monospace;">${esc(txId)}</td></tr>
                            <tr style="background:#f9fafb;"><td style="padding:12px 16px;color:#6b7280;font-size:13px;">Date</td><td style="padding:12px 16px;color:#1f2937;font-size:14px;">${esc(frDate())}</td></tr>
                        </table>
                        <p>Pour toute question, répondez simplement à cet email ou contactez-nous au +229 01 60 32 21 21.</p>
                        <p style="margin-top:24px;">Avec toute notre considération,<br><strong>L'équipe Retour Gagnant Bénin</strong></p>
                    </div>
                    <div style="padding:16px 40px;background:#0d1117;text-align:center;">
                        <p style="margin:0;color:#6b7280;font-size:11px;line-height:1.6;">
                            Ce reçu vaut preuve de paiement. Conservez-le précieusement.<br>
                            &copy; ${new Date().getFullYear()} Retour Gagnant Bénin : <a href="${SITE}" style="color:#008751;text-decoration:none;">${SITE.replace('https://', '')}</a>
                        </p>
                    </div>
                </div>`,
                context: 'doc_payment_receipt',
                relatedId: doc.id,
                ...(pdfBase64 ? {
                    attachments: [{
                        filename: `facture-${numero.replace(/[^a-zA-Z0-9-]/g, '_')}.pdf`,
                        content: pdfBase64,
                        contentType: 'application/pdf'
                    }]
                } : {})
            })
        } catch (e) {
            console.error('[DOC-PAYMENT] reçu client échoué (non bloquant):', e instanceof Error ? e.message : e)
        }
    }
}

type ResultatPaiementDocument = {
    success: boolean; alreadyPaid?: boolean; partial?: boolean
    encaisseXOF?: number; soldeXOF?: number
    error?: string; status?: number; code?: string
    /** Prestataire pas encore fixé (202) : rien d'écrit, à revérifier. */
    pending?: boolean
}

/**
 * Paiement vérifié chez le prestataire, mais le document est déjà réglé par
 * une autre transaction (ou n'est plus payable) : rien ne lui est rattaché.
 * Jamais un succès : 409 COMMANDE_NON_PAYABLE et trace pour régularisation.
 */
export async function nonRattache(docId: string, provider: string, transactionId: string, statut: unknown): Promise<ResultatPaiementDocument & { code: string; status: number; error: string }> {
    await logWebhookFailure(supabase, {
        provider, eventType: 'document_non_payable', reference: transactionId,
        payload: { document_id: docId, status: statut ?? null },
        error: 'Paiement vérifié chez le prestataire, document déjà réglé par une autre transaction ou non payable : à régulariser.',
    })
    return {
        success: false, status: 409, code: 'COMMANDE_NON_PAYABLE',
        error: 'Paiement reçu, mais ce document est déjà réglé. L’équipe est prévenue et régularise.',
    }
}

/**
 * La transaction est-elle rattachée à CE document : celle du solde, ou un
 * acompte inscrit dessus ? `null` : lecture impossible (l'appelant refuse, 503).
 */
export async function transactionDuDocument(docId: string, paymentTransactionId: unknown, transactionId: string): Promise<boolean | null> {
    if (paymentTransactionId && paymentTransactionId === transactionId) return true
    const { data, error } = await supabase
        .from('paiements_manuels').select('id').eq('document_id', docId).eq('reference', transactionId).limit(1)
    if (error) return null
    return !!data && data.length > 0
}

/**
 * La transaction a-t-elle déjà servi HORS de ce document (commande, billet,
 * dossier, autre devis ou facture, nationalité, récap) ? Kkiapay ne lie pas la
 * transaction au document : sans ce contrôle, le reçu d'un panier boutique
 * soldait aussi un devis. `null` : lecture impossible (l'appelant refuse, 503).
 */
export async function transactionAilleurs(docId: string, transactionId: string): Promise<boolean | null> {
    const { usages, erreur } = await usagesTransaction(supabase, transactionId)
    if (erreur) return null
    return usages.some(u => !(u.table === 'documents_financiers' && u.id === docId)
        && !(u.table === 'paiements_manuels' && u.documentId === docId))
}

/**
 * Paiement encaissé, document que la base refuse de passer « payé ». Toujours
 * tracé : au rejeu, l'encaissement déjà inscrit suffit à répondre succès.
 * Mois comptable clos (déclencheur check_period_not_locked, 23514) : 409
 * COMMANDE_NON_PAYABLE, une reprise n'y changerait rien. Autre erreur : 500.
 */
export async function soldeRefuse(docId: string, provider: string, transactionId: string, erreur: { code?: string; message: string }): Promise<ResultatPaiementDocument & { status: number; error: string }> {
    const moisClos = erreur.code === '23514' && /p[ée]riode comptable/i.test(erreur.message)
    await logWebhookFailure(supabase, {
        provider, eventType: moisClos ? 'document_mois_clos' : 'document_non_solde', reference: transactionId,
        payload: { document_id: docId },
        error: `Paiement encaissé, document non passé « payé »${moisClos ? ' : il date d’un mois comptable clos' : ''}. À solder à la main. ${erreur.message}`,
    })
    return moisClos
        ? { success: false, status: 409, code: 'COMMANDE_NON_PAYABLE', error: 'Paiement reçu. Ce document date d’un mois comptable clos : l’équipe est prévenue et régularise.' }
        : { success: false, status: 500, error: erreur.message }
}

const DEJA_UTILISEE: ResultatPaiementDocument = {
    success: false, status: 409, code: 'TRANSACTION_DEJA_UTILISEE',
    error: 'Transaction déjà utilisée pour un autre paiement.',
}

/**
 * Document qui ne se règle pas (devis non signé, brouillon…) : rien n'y est
 * encaissé. Transaction utilisée ailleurs : 409 TRANSACTION_DEJA_UTILISEE.
 * Argent vérifié chez le prestataire : trace + 409 COMMANDE_NON_PAYABLE (voir
 * nonRattache). Sinon 409 NON_PAYABLE, rien d'écrit.
 */
export async function documentNonPayable(docId: string, provider: 'kkiapay' | 'fedapay', transactionId: string, statut: unknown): Promise<ResultatPaiementDocument> {
    const ailleurs = await transactionAilleurs(docId, transactionId)
    if (ailleurs === null) return { success: false, error: 'Vérification indisponible', status: 503 }
    if (ailleurs) return DEJA_UTILISEE
    const v = provider === 'kkiapay' ? await verifyKkiapay(transactionId) : await verifyFedapay(transactionId)
    if (v.ok) return nonRattache(docId, provider, transactionId, statut)
    return { success: false, status: 409, code: 'NON_PAYABLE', error: 'Ce document ne peut pas être réglé.' }
}

/**
 * Transaction déjà inscrite sur ce document. Encore ouvert : acompte (webhook
 * passé avant le portail), annoncé comme tel avec le solde restant.
 */
async function rejeu(doc: Pick<DocRow, 'id' | 'total' | 'currency' | 'status'>, transactionId: string): Promise<ResultatPaiementDocument> {
    if (doc.status === 'paye') return { success: true, alreadyPaid: true }
    const [du, { data: ligne }] = await Promise.all([
        resteDuDocument(supabase, doc),
        supabase.from('paiements_manuels').select('montant').eq('document_id', doc.id).eq('reference', transactionId).limit(1).maybeSingle(),
    ])
    return {
        success: true, alreadyPaid: true, partial: !!du && du.resteXOF > 0,
        encaisseXOF: Number(ligne?.montant) || undefined, soldeXOF: du?.resteXOF,
    }
}

/* ── Confirmation centrale ─────────────────────────────────────── */
export async function confirmDocumentPayment(opts: {
    docId: string
    provider: 'kkiapay' | 'fedapay'
    transactionId: string
    /** Acompte : montant XOF réellement demandé au client. Absent : le RESTE DÛ calculé ici. */
    expectedXOF?: number
}): Promise<ResultatPaiementDocument> {
    const { docId, provider, transactionId, expectedXOF } = opts
    if (!docId || !transactionId) return { success: false, error: 'Paramètres manquants', status: 400 }

    const { data: doc, error: docErr } = await supabase
        .from('documents_financiers')
        .select('id, client_id, type, numero, total, currency, status, client_nom, client_prenom, client_email, client_phone, client_adresse, items, sous_total, total_tva, remise, notes, paid_at, payment_transaction_id')
        .eq('id', docId)
        .maybeSingle()
    if (docErr || !doc) return { success: false, error: 'Document introuvable', status: 404 }

    /* Transaction déjà rattachée à CE document (celle du solde, ou un acompte
       inscrit dessus) : succès, sans rien réécrire. Contrôlé avant le montant :
       le rejeu d'un acompte se comparerait sinon au reste dû qu'il a réduit. */
    const sienne = await transactionDuDocument(docId, doc.payment_transaction_id, transactionId)
    if (sienne === null) return { success: false, error: 'Vérification indisponible', status: 503 }
    if (sienne) return rejeu(doc, transactionId)

    /* Devis non signé : jamais réglé ni converti en facture, quel que soit le
       chemin (portail, app, webhook Kkiapay). Même règle que la route de
       paiement de l'app (lib/mobile-document-actions : devis payable = « accepte »).
       Argent encaissé : trace + 409 COMMANDE_NON_PAYABLE. */
    if (doc.status !== 'paye' && doc.type === 'devis' && doc.status !== 'accepte') {
        return documentNonPayable(docId, provider, transactionId, doc.status)
    }

    // Transaction déjà consommée ailleurs : rien n'est inscrit sur ce document.
    const ailleurs = await transactionAilleurs(docId, transactionId)
    if (ailleurs === null) return { success: false, error: 'Vérification indisponible', status: 503 }
    if (ailleurs) return DEJA_UTILISEE

    // Vérification provider + montant (anti-fraude)
    const verify = provider === 'kkiapay' ? await verifyKkiapay(transactionId) : await verifyFedapay(transactionId)
    if (!verify.ok) return nonConfirme(verify.reason)
    // Déjà payé par une autre transaction : l'argent est vérifié, rien ne lui est rattaché (trace).
    if (doc.status === 'paye') return nonRattache(docId, provider, transactionId, doc.status)
    // ── ACOMPTE ou SOLDE ? ────────────────────────────────────────
    // Un acompte est valide s'il couvre le montant ANNONCÉ au client
    // (expectedXOF) ; sans annonce, le versement doit couvrir le reste dû.
    const du = await resteDuDocument(supabase, doc)
    if (!du) return { success: false, error: `Reste dû illisible (taux ${doc.currency} ou encaissements)`, status: 503 }
    const { totalXOF, dejaPayeXOF: cumulAvant } = du
    const paidXOF = Number(verify.amount) || 0
    const attenduXOF = expectedXOF && expectedXOF > 0 ? expectedXOF : du.resteXOF
    if (!couvreDuXof(paidXOF, attenduXOF)) {
        // L'argent est chez le prestataire et rien n'est inscrit : trace pour régularisation.
        await logWebhookFailure(supabase, {
            provider, eventType: 'document_montant_insuffisant', reference: transactionId,
            payload: { document_id: docId, encaisse_xof: paidXOF, attendu_xof: attenduXOF },
            error: 'Paiement vérifié chez le prestataire, montant inférieur au dû : rien n’est inscrit sur le document, à régulariser.',
        })
        return {
            success: false, code: 'MONTANT_INCORRECT', status: 400,
            error: expectedXOF && expectedXOF > 0 ? 'Montant encaissé inférieur à l’acompte demandé' : 'Montant encaissé inférieur au reste dû',
        }
    }

    // Moyen EXACT (carte / Mobile Money…) lu chez le prestataire
    const moyen = (await detaillerMoyenPaiement(provider, transactionId)) || provider

    // Enregistrement de l'encaissement (idempotent par transaction)
    const encaissement = await insertOnce(supabase, 'paiements_manuels', {
        document_id: docId,
        type: typeEncaissement(moyen),
        montant: paidXOF,
        date_paiement: new Date().toISOString().slice(0, 10),
        reference: transactionId,
        notes: `Encaissement en ligne (${provider}) : TX ${transactionId}`,
    }, `payment:${provider}:${transactionId}`)
    if (encaissement.status === 'duplicate') {
        /* La clé d'unicité porte sur la transaction seule : le doublon peut
           être l'encaissement d'un AUTRE document. Succès seulement s'il est
           inscrit sur celui-ci. */
        const sien = await transactionDuDocument(docId, null, transactionId)
        if (sien === null) return { success: false, error: 'Vérification indisponible', status: 503 }
        if (sien) return rejeu(doc, transactionId)
        return DEJA_UTILISEE
    }

    if (encaissement.status === 'error') {
        // Refusé par la base (contrainte, panne) : un acompte n'aurait sinon laissé aucune trace.
        await logWebhookFailure(supabase, {
            provider, eventType: 'encaissement_non_inscrit', reference: transactionId,
            payload: { document_id: docId, encaisse_xof: paidXOF },
            error: `Paiement vérifié, encaissement non inscrit sur le document : à saisir à la main. ${encaissement.message}`,
        })
    }

    const cumul = cumulAvant + paidXOF
    const soldeXOF = Math.max(0, totalXOF - cumul)
    // Document soldé si le cumul couvre le total (tolérance 2%)
    const solde = cumul >= Math.floor(totalXOF * 0.98)

    // ── ACOMPTE : le document reste ouvert, aucune conversion en facture ──
    if (!solde) {
        void supabase.from('messages').insert([{
            nom: `${doc.client_prenom || ''} ${doc.client_nom || ''}`.trim() || doc.client_email || 'Client',
            email: doc.client_email || 'contact@retourgagnantbenin.bj',
            sujet: `Acompte reçu : ${doc.numero || doc.id.slice(0, 8)}`,
            message: `Acompte de ${paidXOF.toLocaleString('fr-FR')} XOF encaissé via ${provider} (TX ${transactionId}). Solde restant : ${soldeXOF.toLocaleString('fr-FR')} XOF.`,
            type: 'paiement',
            lu: false,
        }]).then(() => {})
        return { success: true, partial: true, encaisseXOF: paidXOF, soldeXOF }
    }

    // Garde atomique : seul le chemin qui gagne la transition envoie les emails.
    // NB colonnes réelles : payment_provider + payment_transaction_id (le portail
    // écrivait `payment_id`, colonne inexistante → update rejeté silencieusement).
    // TRAÇABILITÉ COMPTABLE : un DEVIS payé est automatiquement converti en
    // FACTURE (type='facture' + n° de facture) pour entrer dans la comptabilité,
    // qui ne comptabilise l'encaissé que sur les factures.
    const convertToInvoice = doc.type === 'devis'
    // Une facture porte TOUJOURS un numéro de la série FAC (jamais le n° DEV
    // d'origine) : exigence de numérotation par série. Le devis d'origine
    // est conservé en note pour la traçabilité.
    let invoiceNumero = doc.numero
    const updatePayload: Record<string, unknown> = {
        status: 'paye',
        payment_provider: provider,
        payment_method: moyen,
        payment_transaction_id: transactionId,
        paid_at: new Date().toISOString(),
    }
    if (convertToInvoice) {
        invoiceNumero = await nextDocumentNumber(supabase, 'facture')
        updatePayload.type = 'facture'
        updatePayload.numero = invoiceNumero
        updatePayload.notes = `${doc.notes ? doc.notes + '\n' : ''}Facture issue du devis ${doc.numero || '(sans n°)'} accepté et payé.`
    }
    const { data: updated, error: updErr } = await supabase
        .from('documents_financiers')
        .update(updatePayload)
        .eq('id', docId)
        .neq('status', 'paye')
        .select('id')
    if (updErr) return soldeRefuse(docId, provider, transactionId, updErr)
    if (!updated || updated.length === 0) {
        // Soldé entre-temps : succès seulement si c'est par CETTE transaction.
        const { data: relu } = await supabase
            .from('documents_financiers').select('status, payment_transaction_id').eq('id', docId).maybeSingle()
        if (relu?.status === 'paye' && relu.payment_transaction_id === transactionId) return { success: true, alreadyPaid: true }
        return nonRattache(docId, provider, transactionId, relu?.status)
    }

    // Notification in-app + emails (fire-and-forget)
    const typeLabel = doc.type === 'devis' ? 'Devis' : 'Facture'
    void supabase.from('messages').insert([{
        nom: `${doc.client_prenom || ''} ${doc.client_nom || ''}`.trim() || doc.client_email || 'Client',
        email: doc.client_email || 'contact@retourgagnantbenin.bj',
        sujet: `Paiement reçu : ${typeLabel} ${doc.numero || doc.id.slice(0, 8)}`,
        message: `${typeLabel} ${doc.numero || doc.id} payé(e) : ${doc.total} ${doc.currency} via ${provider} (TX ${transactionId}).`,
        type: 'paiement',
        lu: false,
    }]).then(() => {})
    void sendDocPaymentEmails(doc as DocRow, provider, transactionId)

    return { success: true, encaisseXOF: paidXOF, soldeXOF: 0 }
}

/** Envoi des emails pour un document DÉJÀ marqué payé par un autre chemin
 *  (utilisé par /api/client/payment/confirm qui a sa propre garde atomique). */
export async function sendDocumentPaymentEmails(docId: string, provider: string, transactionId: string): Promise<void> {
    const { data: doc } = await supabase
        .from('documents_financiers')
        .select('id, client_id, type, numero, total, currency, status, client_nom, client_prenom, client_email, client_phone, client_adresse, items, sous_total, total_tva, remise, notes, paid_at')
        .eq('id', docId)
        .maybeSingle()
    if (doc) await sendDocPaymentEmails(doc as DocRow, provider, transactionId)
}
