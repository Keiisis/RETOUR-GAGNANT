// ══════════════════════════════════════════════════════════════
//  Régler un devis ou une facture depuis l'application.
//
//  GET  → ce que le client peut faire de CE document (signer, payer), le
//         reste dû en XOF et, s'il existe, le lien public du site qui sait
//         l'encaisser par d'autres moyens.
//  POST { transaction_id } → confirmation d'un paiement Kkiapay fait dans
//         l'application. Même fonction que le portail et le webhook
//         (confirmDocumentPayment) : transaction relue chez Kkiapay, montant
//         contrôlé contre le reste dû calculé ICI, encaissement inscrit dans
//         paiements_manuels, document soldé (un devis devient facture), reçu
//         client et alerte équipe. Le téléphone ne fournit aucun montant.
//
//  Identité : le jeton (getMobileUser), jamais le corps. Le document d'un
//  autre répond 404, comme un document inexistant.
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { getMobileUser, refusMobile } from '@/lib/mobile-auth'
import { guardPublic } from '@/lib/api-guard'
import { PAYMENT_ROUTE_LIMIT } from '@/lib/rate-limit'
import { confirmDocumentPayment, documentNonPayable } from '@/lib/document-payment'
import { documentDuClient, etatReglement } from '@/lib/mobile-document-actions'

type Contexte = { params: Promise<{ id: string }> }

const introuvable = () => NextResponse.json({ error: 'Document introuvable' }, { status: 404 })
const tauxIndisponible = (devise: string | null) =>
    NextResponse.json({ error: `Taux ${devise || 'de la devise'} indisponible : réessayez plus tard.` }, { status: 503 })

export async function GET(req: NextRequest, { params }: Contexte) {
    const compte = await getMobileUser(req)
    if (!compte) return refusMobile(req)

    const { id } = await params
    const doc = await documentDuClient(id, compte)
    if (!doc) return introuvable()

    const etat = await etatReglement(doc)
    if (!etat) return tauxIndisponible(doc.currency)

    return NextResponse.json({ id: doc.id, type: doc.type, numero: doc.numero, statut: doc.status, ...etat })
}

export async function POST(req: NextRequest, { params }: Contexte) {
    const compte = await getMobileUser(req)
    if (!compte) return refusMobile(req)
    const trop = guardPublic(req, 'mobile/invoices/payer', PAYMENT_ROUTE_LIMIT, compte.id)
    if (trop) return trop

    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const transactionId = String(body?.transaction_id || '').trim()
    if (!transactionId) return NextResponse.json({ error: 'transaction_id requis' }, { status: 400 })

    const doc = await documentDuClient(id, compte)
    if (!doc) return introuvable()

    /* Document déjà payé : la fonction partagée décide (rejeu de SA transaction
       = succès ; autre transaction encaissée = 409 COMMANDE_NON_PAYABLE tracé ;
       transaction utilisée ailleurs = 409 TRANSACTION_DEJA_UTILISEE). */
    let r: Awaited<ReturnType<typeof confirmDocumentPayment>>
    if (doc.status === 'paye') {
        r = await confirmDocumentPayment({ docId: doc.id, provider: 'kkiapay', transactionId })
    } else {
        const etat = await etatReglement(doc)
        if (!etat) return tauxIndisponible(doc.currency)
        r = etat.peut_payer
            ? await confirmDocumentPayment({ docId: doc.id, provider: 'kkiapay', transactionId, expectedXOF: etat.reste_xof })
            // Devis non signé, brouillon… : argent encaissé = trace + COMMANDE_NON_PAYABLE ; sinon NON_PAYABLE.
            : await documentNonPayable(doc.id, 'kkiapay', transactionId, doc.status)
    }
    // Prestataire pas encore fixé : même contrat que /api/checkout/verify.
    if (r.pending) return NextResponse.json({ success: false, pending: true }, { status: 202 })
    if (!r.success) return NextResponse.json({ error: r.error, code: r.code }, { status: r.status || 500 })

    return NextResponse.json({
        success: true,
        deja_payee: !!r.alreadyPaid,
        partiel: !!r.partial,
        encaisse_xof: r.encaisseXOF ?? null,
        // Rejeu sur un document soldé : rien ne reste dû (réponse d'avant, gardée pour l'app).
        reste_xof: r.soldeXOF ?? (doc.status === 'paye' ? 0 : null),
    })
}
