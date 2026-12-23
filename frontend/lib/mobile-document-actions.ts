// ══════════════════════════════════════════════════════════════
//  Devis et factures (documents_financiers) dans l'application : ce que le
//  client peut en faire, décidé par le SERVEUR, jamais par le téléphone.
//
//  Règles de l'espace client du site :
//   · signer : devis « envoye » (client/documents/[id], canSign) ;
//   · payer  : facture « envoye » (canPay) ou « en_retard » (client/factures
//     et client/payer la proposent : une facture échue reste due) ; devis
//     « accepte » (le portail fait régler un devis signé, converti en
//     facture au paiement par confirmDocumentPayment).
//  Montant : le RESTE dû en XOF = total converti − encaissements déjà
//  enregistrés (paiements_manuels) : resteDuDocument, le calcul que
//  confirmDocumentPayment exige aussi (app, webhook).
//  Appartenance : celle de la liste /api/mobile/invoices — le compte, ou à
//  défaut l'email du COMPTE d'authentification (jamais celui du profil, que
//  le client réécrit lui-même) sur un document qui ne porte aucun compte.
// ══════════════════════════════════════════════════════════════
import { supabaseServeur as supabase } from '@/lib/supabase-serveur'
import type { CompteMobile } from '@/lib/mobile-auth'
import { resteDuDocument } from '@/lib/document-payment'

export interface DocumentClient {
    id: string
    type: string
    numero: string | null
    status: string
    total: number
    currency: string | null
    client_id: string | null
    client_email: string | null
    parent_devis_id: string | null
    payment_transaction_id: string | null
}

const CHAMPS = 'id, type, numero, status, total, currency, client_id, client_email, parent_devis_id, payment_transaction_id'

/** Le document s'il a été émis et appartient au client du jeton, sinon null. */
export async function documentDuClient(id: string, client: CompteMobile): Promise<DocumentClient | null> {
    const { data } = await supabase.from('documents_financiers').select(CHAMPS).eq('id', id).maybeSingle()
    const doc = data as DocumentClient | null
    // Brouillon = document interne, jamais montré au client.
    if (!doc || doc.status === 'brouillon') return null
    if (doc.client_id) return doc.client_id === client.id ? doc : null
    return client.email && String(doc.client_email || '').trim().toLowerCase() === client.email ? doc : null
}

export interface EtatReglement {
    peut_signer: boolean
    peut_payer: boolean
    deja_paye_xof: number
    reste_xof: number
    /** Page publique du site (lien à capacité, sans connexion) qui sait encaisser CE document. */
    lien_public: string | null
}

/** null : taux ou encaissements illisibles, aucun montant fiable à demander. */
export async function etatReglement(doc: DocumentClient): Promise<EtatReglement | null> {
    const du = await resteDuDocument(supabase, doc)
    if (!du) return null
    const { dejaPayeXOF: dejaPaye, resteXOF: reste } = du

    const facture = doc.type === 'facture'
    const peutPayer = reste > 0 && (
        (facture && (doc.status === 'envoye' || doc.status === 'en_retard'))
        || (doc.type === 'devis' && doc.status === 'accepte')
    )

    return {
        peut_signer: doc.type === 'devis' && doc.status === 'envoye',
        peut_payer: peutPayer,
        deja_paye_xof: dejaPaye,
        reste_xof: reste,
        /* Le portail n'encaisse pas une facture émise sans devis (il la tient
           pour la preuve d'un paiement déjà reçu) : ne pas y envoyer le
           client pour un bouton qui n'existe pas. */
        lien_public: peutPayer && (!facture || !!doc.parent_devis_id) ? `/portail/${doc.id}` : null,
    }
}
