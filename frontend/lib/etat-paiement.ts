// ══════════════════════════════════════════════════════════════
//  Où en est le paiement d'une cible, en UNE réponse du serveur.
//
//  L'application recomposait cet état avec verify, billets, factures,
//  propositions et commandes. GET /api/mobile/paiements/etat le lui donne.
//
//    paye          cible réglée ; avec `tx` : par CETTE transaction (acompte
//                  inscrit sur un document compris)
//    a_regulariser `tx` encaissée chez Kkiapay, que la cible n'absorbera pas
//                  (réglée autrement, close, montant insuffisant, transaction
//                  consommée ailleurs) : ne jamais repayer, l'équipe régularise
//    attente       `tx` pas encore tranchée (opérateur, Kkiapay muet, ou
//                  encaissée et bientôt soldée par verify / le webhook)
//    refuse        `tx` FAILED chez Kkiapay
//    impaye        sans `tx`, rien d'encaissé à cet instant
//
//  Séjour : commande soldée ne veut pas dire place acquise. Réservation
//  « payee » → paye ; encore « attente_paiement » (confirmation en cours) →
//  attente ; place revendue ou annulée → a_regulariser, avec ou sans `tx`.
//
//  LECTURE SEULE : ne solde rien, n'écrit rien, aucune trace. Serveur uniquement.
// ══════════════════════════════════════════════════════════════
import type { SupabaseClient } from '@supabase/supabase-js'
import type { CompteMobile } from '@/lib/mobile-auth'
import {
    appartientAuClient, couvreDuXof, libreOuAuClient, montantCouvert, propositionReglee, refProposition,
    usagesTransaction, verifierKkiapay, type UsageTransaction,
} from '@/lib/mobile-paiement'
import { documentDuClient, etatReglement } from '@/lib/mobile-document-actions'
import { transactionDuDocument } from '@/lib/document-payment'
import { prixPlace } from '@/lib/inscription-paiement'
import { toXOFStrict } from '@/lib/server-rates'
import { ZONE_COMMANDE_SEJOUR } from '@/lib/sejours-paiement'
import { statutsSoldables } from '@/lib/commande-apres-paiement'

export const TYPES_PAIEMENT = ['commande', 'proposition', 'document', 'billet'] as const
export type TypePaiement = (typeof TYPES_PAIEMENT)[number]

export interface ReponseEtat {
    etat: 'paye' | 'a_regulariser' | 'attente' | 'refuse' | 'impaye'
    order_id?: string
}

/** Lecture de base en échec : la route répond 503, jamais un état supposé. */
class LectureImpossible extends Error {}
const lu = <T>(r: { data: T; error: { message: string } | null }): T => {
    if (r.error) throw new LectureImpossible(r.error.message)
    return r.data
}

interface Cible {
    reglee: boolean
    /** Réglée par la transaction demandée. */
    parTx: boolean
    /** La transaction, une fois encaissée, peut-elle encore la régler (statut et montant) ? */
    absorbe: (encaisseXof: number) => Promise<boolean>
    /** Cet usage de la transaction est-il celui de la cible elle-même ? */
    sien: (u: UsageTransaction) => boolean
    order_id?: string
    /** Réglée : état à rendre, `paye` sauf séjour dont la place n'est pas confirmée. */
    etatRegle?: ReponseEtat['etat']
}

interface LigneCommande { id: string; amount: number | null; currency: string | null; payment_status: string | null; transaction_id: string | null }

/** Même règle que verify et le webhook : statut soldable (statutsSoldables), dû converti en XOF. */
async function commandeAbsorbe(db: SupabaseClient, o: LigneCommande, encaisseXof: number): Promise<boolean> {
    const soldables = await statutsSoldables(db, o.id, o.payment_status).catch((e: Error) => { throw new LectureImpossible(e.message) })
    if (!soldables.includes(String(o.payment_status))) return false
    const du = await toXOFStrict(Number(o.amount) || 0, o.currency || 'XOF')
    if (du === null) throw new LectureImpossible('taux indisponible')
    return couvreDuXof(encaisseXof, du)
}

async function lireUsages(db: SupabaseClient, tx: string): Promise<UsageTransaction[]> {
    const { usages, erreur } = await usagesTransaction(db, tx)
    if (erreur) throw new LectureImpossible(erreur)
    return usages
}

/** Commande supprimée après classification : sa transaction figure-t-elle sur une facture ou un encaissement du compte ? */
async function figureEnComptabilite(db: SupabaseClient, tx: string, compte: CompteMobile): Promise<boolean> {
    const usages = await lireUsages(db, tx)
    const { proposition, erreur } = await propositionReglee(db, usages)
    if (erreur) throw new LectureImpossible(erreur)
    if (proposition) return libreOuAuClient(proposition, compte.id, compte.email)
    for (const u of usages) {
        if (u.table === 'documents_financiers' && appartientAuClient(u, compte.id, compte.email)) return true
        if (u.table === 'paiements_manuels' && u.documentId && await documentDuClient(u.documentId, compte)) return true
    }
    return false
}

const CHAMPS_COMMANDE = 'id, amount, currency, payment_status, transaction_id'

async function cibleCommande(db: SupabaseClient, id: string, tx: string, compte: CompteMobile): Promise<Cible | 'reglee' | null> {
    const o = lu(await db.from('orders').select(`${CHAMPS_COMMANDE}, customer_email, shipping_zone`).eq('id', id).maybeSingle())
    if (!o) return tx && await figureEnComptabilite(db, tx, compte) ? 'reglee' : null
    if (!libreOuAuClient({ email: o.customer_email }, compte.id, compte.email)) return null
    const reglee = o.payment_status === 'completed'
    let etatRegle: ReponseEtat['etat'] = 'paye'
    if (reglee && o.shipping_zone === ZONE_COMMANDE_SEJOUR) {
        const r = lu(await db.from('sejour_reservations').select('statut').eq('order_id', o.id).maybeSingle())
        etatRegle = r?.statut === 'payee' ? 'paye' : r?.statut === 'attente_paiement' ? 'attente' : 'a_regulariser'
    }
    return {
        reglee,
        etatRegle,
        parTx: reglee && o.transaction_id === tx,
        absorbe: x => commandeAbsorbe(db, o, x),
        sien: u => u.table === 'orders' && u.id === o.id,
        order_id: String(o.id),
    }
}

async function cibleProposition(db: SupabaseClient, id: string, tx: string, compte: CompteMobile): Promise<Cible | null> {
    const p = lu(await db.from('ai_client_proposals').select('id, status, client_id, client_email').eq('id', id).maybeSingle())
    if (!p || !libreOuAuClient({ clientId: p.client_id, email: p.client_email }, compte.id, compte.email)) return null
    /* Écriture comptable unique de la proposition : elle fait foi, la commande
       soldée étant supprimée après classification (sauf catégorie boutique). */
    const ref = refProposition(String(p.id))
    const [rc, rf, re] = await Promise.all([
        db.from('orders').select(CHAMPS_COMMANDE).eq('shipping_address', p.id).eq('shipping_zone', 'proposal').order('created_at', { ascending: false }),
        db.from('documents_financiers').select('payment_transaction_id').eq('source_ref', ref).maybeSingle(),
        db.from('paiements_manuels').select('reference').eq('source_ref', ref).maybeSingle(),
    ])
    const commandes = (lu(rc) || []) as LigneCommande[]
    const facture = lu(rf)
    const encaissement = lu(re)
    const txEcriture = facture?.payment_transaction_id || encaissement?.reference || null
    const soldees = commandes.filter(o => o.payment_status === 'completed')
    const reglee = p.status === 'paid' || !!facture || !!encaissement || soldees.length > 0
    return {
        reglee,
        parTx: txEcriture ? txEcriture === tx : soldees.some(o => o.transaction_id === tx),
        absorbe: async x => {
            for (const o of commandes) if (await commandeAbsorbe(db, o, x)) return true
            return false
        },
        sien: u => u.table === 'orders' && commandes.some(o => o.id === u.id),
        order_id: (soldees[0] ?? commandes[0])?.id,
    }
}

async function cibleDocument(id: string, tx: string, compte: CompteMobile): Promise<Cible | null> {
    const doc = await documentDuClient(id, compte)
    if (!doc) return null
    const parTx = tx ? await transactionDuDocument(doc.id, doc.payment_transaction_id, tx) : false
    const etat = await etatReglement(doc)
    if (parTx === null || !etat) throw new LectureImpossible('document illisible')
    return {
        reglee: doc.status === 'paye' || etat.reste_xof === 0,
        parTx,
        absorbe: async x => etat.peut_payer && couvreDuXof(x, etat.reste_xof),
        sien: () => false, // rattachée à ce document : parTx a déjà répondu
    }
}

async function cibleBillet(db: SupabaseClient, id: string, tx: string, compte: CompteMobile): Promise<Cible | null> {
    const r = lu(await db.from('event_registrations')
        .select('id, event_id, email, payment_status, ticket_type, transaction_id').eq('id', id).maybeSingle())
    // Même appartenance que PATCH /api/mobile/events : l'e-mail du compte.
    if (!r || !appartientAuClient({ email: r.email }, null, compte.email)) return null
    const reglee = r.payment_status === 'completed'
    return {
        reglee,
        parTx: reglee && r.transaction_id === tx,
        absorbe: async x => {
            const ev = lu(await db.from('events').select('price_standard, price_vip, currency').eq('id', r.event_id).maybeSingle())
            const prix = ev && await prixPlace(ev, r.ticket_type === 'vip' ? 'vip' : 'standard')
            return !!prix && prix.ttcXof !== null && montantCouvert(x, Number(prix.ttcXof))
        },
        sien: u => u.table === 'event_registrations' && u.id === r.id,
    }
}

/** `tx` : '' si absente. 'introuvable' : cible inconnue OU d'un autre compte (indistinctes). */
export async function etatPaiement(
    db: SupabaseClient,
    o: { type: TypePaiement; id: string; tx: string; compte: CompteMobile },
): Promise<ReponseEtat | 'introuvable' | 'indisponible'> {
    const { type, id, tx, compte } = o
    try {
        const cible = type === 'commande' ? await cibleCommande(db, id, tx, compte)
            : type === 'proposition' ? await cibleProposition(db, id, tx, compte)
                : type === 'document' ? await cibleDocument(id, tx, compte)
                    : await cibleBillet(db, id, tx, compte)
        if (!cible) return 'introuvable'
        if (cible === 'reglee') return { etat: 'paye' }

        const rendre = (etat: ReponseEtat['etat']): ReponseEtat => ({
            etat,
            ...(cible.order_id ? { order_id: cible.order_id } : {}),
        })
        const regle = cible.etatRegle ?? 'paye'
        if (!tx) return rendre(cible.reglee ? regle : 'impaye')
        if (cible.parTx) return rendre(regle)

        const v = await verifierKkiapay(db, tx)
        if (v.issue === 'refuse') return rendre('refuse')
        if (!v.ok) return rendre('attente')
        if (cible.reglee || !(await cible.absorbe(v.montant))) return rendre('a_regulariser')
        // Une commande qui porte la transaction sans être soldée ne l'a pas consommée.
        const ailleurs = (await lireUsages(db, tx)).some(u => !cible.sien(u) && !(u.table === 'orders' && u.statut !== 'completed'))
        return rendre(ailleurs ? 'a_regulariser' : 'attente')
    } catch (e) {
        if (!(e instanceof LectureImpossible)) throw e
        console.error('[etat-paiement]', type, id, e.message)
        return 'indisponible'
    }
}
