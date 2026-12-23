// ══════════════════════════════════════════════════════════════
//  Paiements de l'application mobile : preuve, montant, unicité.
//
//  Trois routes mobiles (boutique, événements, dossiers) vérifiaient une
//  transaction Kkiapay chacune à sa façon, et aucune ne contrôlait :
//    · le MONTANT encaissé face au prix serveur (payer 100 XOF suffisait à
//      obtenir un billet VIP ou une commande complète) ;
//    · la RÉUTILISATION d'une transaction déjà consommée ailleurs (le même
//      reçu ouvrait plusieurs inscriptions, commandes ou dossiers).
//  Ce module centralise les trois contrôles. Serveur uniquement.
// ══════════════════════════════════════════════════════════════
import type { SupabaseClient } from '@supabase/supabase-js'
import { motifEmailExact } from './email-motif'
import { toXOFStrict } from '@/lib/server-rates'
import { ttcFromHt } from '@/lib/tax'
import { logWebhookFailure } from '@/lib/payment-integrity'

export interface VerifKkiapay {
    ok: boolean
    status: string
    /** Montant confirmé par la passerelle, en XOF (0 si inconnu). */
    montant: number
    /** 'refuse' : FAILED (définitif) ou référence invalide ; 'attente' : autre statut rendu
     *  par Kkiapay (PENDING…) ; 'injoignable' : pas de statut exploitable, clés absentes. */
    issue: 'paye' | 'refuse' | 'attente' | 'injoignable'
}

/** Interroge Kkiapay (statut + montant). Fail-closed : sans clé, rien n'est prouvé. */
export async function verifierKkiapay(db: SupabaseClient, transactionId: string): Promise<VerifKkiapay> {
    const tx = String(transactionId || '').trim()
    if (!tx || tx.length > 128) return { ok: false, status: 'transaction_invalide', montant: 0, issue: 'refuse' }

    const { data: settings, error } = await db
        .from('settings')
        .select('key, value')
        .in('key', ['kkiapay_private_key', 'kkiapay_secret_key', 'kkiapay_sandbox'])
    if (error) return { ok: false, status: 'config_illisible', montant: 0, issue: 'injoignable' }
    const privateKey = settings?.find(s => s.key === 'kkiapay_private_key')?.value
    const secretKey = settings?.find(s => s.key === 'kkiapay_secret_key')?.value
    const sandbox = settings?.find(s => s.key === 'kkiapay_sandbox')?.value === 'true'
    if (!privateKey || !secretKey) return { ok: false, status: 'config_missing', montant: 0, issue: 'injoignable' }

    const apiUrl = sandbox
        ? 'https://api-sandbox.kkiapay.me/api/v1/transactions/status'
        : 'https://api.kkiapay.me/api/v1/transactions/status'
    try {
        const res = await fetch(apiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-private-key': String(privateKey),
                'x-secret-key': String(secretKey),
            },
            body: JSON.stringify({ transactionId: tx }),
        })
        if (!res.ok) return { ok: false, status: `kkiapay_http_${res.status}`, montant: 0, issue: 'injoignable' }
        const data = await res.json()
        const montant = Number(data?.amount)
        const statut = String(data?.status || '')
        return {
            ok: statut === 'SUCCESS',
            status: statut || 'unknown',
            montant: Number.isFinite(montant) && montant > 0 ? montant : 0,
            issue: statut === 'SUCCESS' ? 'paye' : statut === 'FAILED' ? 'refuse' : statut ? 'attente' : 'injoignable',
        }
    } catch (e) {
        return { ok: false, status: e instanceof Error ? e.message : 'verify_failed', montant: 0, issue: 'injoignable' }
    }
}

/**
 * Réponse HTTP d'une transaction non SUCCESS, même contrat que
 * /api/checkout/verify : refus de l'opérateur 400 PAIEMENT_REFUSE (définitif),
 * statut d'attente 202 { pending } (Mobile Money en cours), Kkiapay sans
 * réponse exploitable 502 (à reprendre).
 */
export function reponseNonConfirmee(v: VerifKkiapay): { status: number; corps: Record<string, unknown> } {
    if (v.issue === 'refuse') return { status: 400, corps: { success: false, code: 'PAIEMENT_REFUSE', error: `Paiement refusé (${v.status}).` } }
    if (v.issue === 'attente') return { status: 202, corps: { success: false, pending: true } }
    return { status: 502, corps: { success: false, error: `Kkiapay n’a pas répondu (${v.status}) : vérification à reprendre.` } }
}

/** L'encaissement couvre-t-il le dû ? Tolérance d'arrondi : 1 XOF. */
export function montantCouvert(encaisseXof: number, attenduXof: number): boolean {
    return Number.isFinite(encaisseXof) && Number.isFinite(attenduXof) && encaisseXof + 1 >= attenduXof
}

/** Règle des commandes et des documents : dû converti en XOF, tolérance 2 % (arrondis de conversion, frais). */
export function couvreDuXof(encaisseXof: number, duXof: number): boolean {
    return encaisseXof > 0 && encaisseXof >= Math.floor(duXof * 0.98)
}

/* Services payés sans commande, au forfait saisi dans l'admin (page_sections, `form_settings`). */
const FORFAITS = {
    'logement': { page: 'logement', champ: 'dossier' },
    'recherche-ancestrale': { page: 'nationalite', champ: 'recherche_ancestrale' },
} as const
export type ServiceForfait = keyof typeof FORFAITS
export const estForfait = (service: string): service is ServiceForfait => Object.hasOwn(FORFAITS, service)

/**
 * Forfait relu en base : HT et devise saisis, dû TTC converti en XOF. `null` :
 * tarif non saisi ou illisible, taux de change inconnu. Aucun montant n'est
 * alors vérifiable : l'appelant n'ouvre rien (voir tarifIndisponible).
 */
export async function forfaitService(db: SupabaseClient, service: ServiceForfait): Promise<{ ht: number; devise: string; xof: number } | null> {
    const { page, champ } = FORFAITS[service]
    const { data } = await db.from('page_sections').select('content')
        .eq('page', page).eq('section_key', 'form_settings').maybeSingle()
    const c = (data?.content || {}) as Record<string, unknown>
    const ht = Number(c[`${champ}_amount`])
    if (!Number.isFinite(ht) || ht <= 0) return null
    const devise = String(c[`${champ}_currency`] || 'EUR').toUpperCase()
    const xof = await toXOFStrict(ttcFromHt(ht, devise), devise)
    return xof ? { ht, devise, xof } : null
}

/**
 * Argent encaissé chez le prestataire, forfait indisponible : 503
 * TARIF_INDISPONIBLE, rien d'ouvert. 503 et non 4xx : la file de l'application
 * et le webhook redemandent, et aboutissent une fois le tarif saisi. Page,
 * application et webhook repassent plusieurs fois : une trace par transaction.
 */
export async function tarifIndisponible(
    db: SupabaseClient,
    p: { provider: string; transactionId: string; service: ServiceForfait; encaisseXof: number; details?: Record<string, unknown> },
): Promise<{ status: 503; corps: { success: false; code: 'TARIF_INDISPONIBLE'; error: string } }> {
    await logWebhookFailure(db, {
        provider: p.provider, eventType: 'tarif_indisponible', reference: p.transactionId, unique: true,
        payload: { ...p.details, service: p.service, encaisse_xof: p.encaisseXof },
        error: `Paiement encaissé, tarif « ${p.service} » non saisi ou taux de change illisible : rien n'est ouvert. Saisir le tarif dans l'admin, puis régulariser.`,
    })
    return {
        status: 503,
        corps: { success: false, code: 'TARIF_INDISPONIBLE', error: 'Paiement reçu. Le tarif de ce service est indisponible : l’équipe est prévenue et régularise.' },
    }
}

export interface UsageTransaction {
    table: 'orders' | 'event_registrations' | 'dossier_tracking' | 'documents_financiers'
        | 'nationality_applications' | 'myafro_recap_requests' | 'paiements_manuels'
    id: string
    email: string | null
    clientId: string | null
    /** orders : statut du paiement. */
    statut?: string | null
    /** documents_financiers, paiements_manuels : clé d'origine (`paiement:<tx>` = facture née de CE paiement,
     *  lib/service-invoice ; `proposal:<id court>` = proposition réglée, lib/proposal-classify). */
    sourceRef?: string | null
    /** paiements_manuels : document sur lequel l'encaissement est inscrit (acompte ou solde). */
    documentId?: string | null
    /** dossier_tracking : service du dossier ouvert avec cette transaction. */
    serviceType?: string | null
}

/** Facture établie pour CE paiement de service (lib/service-invoice, clé `paiement:<tx>`), pas une facture réglée par lui. */
export function factureDeCePaiement(u: UsageTransaction, transactionId: string): boolean {
    return u.table === 'documents_financiers' && u.sourceRef === `paiement:${String(transactionId || '').trim()}`
}

/**
 * Où cette transaction a-t-elle déjà servi ? `erreur` est rempli si une
 * lecture a échoué : l'appelant doit alors refuser (503), jamais supposer
 * que la transaction est libre.
 */
export async function usagesTransaction(
    db: SupabaseClient,
    transactionId: string,
): Promise<{ usages: UsageTransaction[]; erreur: string | null }> {
    const tx = String(transactionId || '').trim()
    const [o, e, d, f, n, r, p] = await Promise.all([
        db.from('orders').select('id, customer_email, payment_status').eq('transaction_id', tx).limit(5),
        db.from('event_registrations').select('id, email').eq('transaction_id', tx).limit(5),
        db.from('dossier_tracking').select('id, client_id, client_email, service_type').eq('transaction_id', tx).limit(5),
        db.from('documents_financiers').select('id, client_id, client_email, source_ref').eq('payment_transaction_id', tx).limit(5),
        db.from('nationality_applications').select('id, email').eq('payment_ref', tx).limit(5),
        db.from('myafro_recap_requests').select('id, email').eq('paiement_ref', tx).limit(5),
        // Acompte ou solde inscrit sur un devis / une facture (lib/document-payment) : le document
        // ne porte la transaction en colonne qu'une fois soldé.
        db.from('paiements_manuels').select('id, document_id, source_ref').eq('reference', tx).limit(5),
    ])
    const erreurs = [o, e, d, f, n, r, p].map(x => x.error?.message).filter(Boolean)
    const usages: UsageTransaction[] = [
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...((o.data || []) as any[]).map(x => ({ table: 'orders' as const, id: String(x.id), email: x.customer_email || null, clientId: null, statut: x.payment_status || null })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...((e.data || []) as any[]).map(x => ({ table: 'event_registrations' as const, id: String(x.id), email: x.email || null, clientId: null })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...((d.data || []) as any[]).map(x => ({ table: 'dossier_tracking' as const, id: String(x.id), email: x.client_email || null, clientId: x.client_id || null, serviceType: x.service_type || null })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...((f.data || []) as any[]).map(x => ({ table: 'documents_financiers' as const, id: String(x.id), email: x.client_email || null, clientId: x.client_id || null, sourceRef: x.source_ref || null })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...((n.data || []) as any[]).map(x => ({ table: 'nationality_applications' as const, id: String(x.id), email: x.email || null, clientId: null })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...((r.data || []) as any[]).map(x => ({ table: 'myafro_recap_requests' as const, id: String(x.id), email: x.email || null, clientId: null })),
        ...(p.data || []).map(x => ({ table: 'paiements_manuels' as const, id: String(x.id), email: null, clientId: null, documentId: x.document_id ? String(x.document_id) : null, sourceRef: x.source_ref || null })),
    ]
    return { usages, erreur: erreurs.length ? erreurs.join(' | ') : null }
}

/** Clé d'origine (`source_ref`) de l'écriture comptable d'une proposition réglée : une seule par proposition. */
export const refProposition = (proposalId: string) => `proposal:${proposalId.slice(0, 12)}`

/**
 * Proposition que ces usages ont réglée. Sa commande est supprimée après
 * classification (lib/proposal-classify) : l'écriture comptable, seule à garder
 * la transaction, porte `refProposition`. `null` : aucune.
 */
export async function propositionReglee(
    db: SupabaseClient,
    usages: UsageTransaction[],
): Promise<{ proposition: { id: string; clientId: string | null; email: string | null } | null; erreur: string | null }> {
    const court = usages.map(u => /^proposal:([0-9a-f]{8}-[0-9a-f]{3})$/i.exec(u.sourceRef || '')?.[1]).find(Boolean)
    if (!court) return { proposition: null, erreur: null }
    // Colonne uuid (pas de LIKE) : bornes de l'identifiant court.
    const { data, error } = await db.from('ai_client_proposals').select('id, client_id, client_email')
        .gte('id', `${court}0-0000-0000-000000000000`).lte('id', `${court}f-ffff-ffff-ffffffffffff`)
        .limit(1).maybeSingle()
    return {
        proposition: data ? { id: String(data.id), clientId: data.client_id || null, email: data.client_email || null } : null,
        erreur: error?.message ?? null,
    }
}

/**
 * La transaction a-t-elle déjà servi HORS de la commande `orderId` (billet
 * d'une autre commande, dossier, facture, nationalité, récap) ? Kkiapay et
 * FedaPay ne lient pas la transaction à la commande : sans ce contrôle, les
 * frais d'un dossier payaient aussi une commande boutique. Les commandes
 * elles-mêmes ne sont pas regardées ici (chaque appelant contrôle déjà les
 * commandes « completed »). Partagé par /api/checkout/verify et les webhooks
 * Kkiapay / FedaPay. `erreur` rempli → l'appelant refuse, jamais « libre ».
 */
export async function usageHorsCommande(
    db: SupabaseClient,
    transactionId: string,
    orderId: string,
): Promise<{ ailleurs: UsageTransaction | null; erreur: string | null }> {
    const { usages, erreur } = await usagesTransaction(db, transactionId)
    if (erreur) return { ailleurs: null, erreur }
    // L'inscription portée par CETTE commande (order_id) n'est pas « ailleurs ».
    const { data: regs, error } = await db.from('event_registrations').select('id').eq('order_id', orderId)
    if (error) return { ailleurs: null, erreur: error.message }
    const siennes = new Set((regs || []).map(r => String(r.id)))
    const ailleurs = usages.find(u => u.table !== 'orders' && !(u.table === 'event_registrations' && siennes.has(u.id)))
    return { ailleurs: ailleurs ?? null, erreur: null }
}

/**
 * La ligne appartient-elle au client (compte, sinon email) ? `email` : celui
 * du compte d'authentification ou d'une pièce déjà prouvée, jamais
 * client_profiles.email, que le client réécrit lui-même.
 */
export function appartientAuClient(u: { clientId?: string | null; email?: string | null }, clientId: string | null, email: string): boolean {
    if (clientId && u.clientId && u.clientId === clientId) return true
    const a = String(u.email || '').trim().toLowerCase()
    return !!email && !!a && a === email.trim().toLowerCase()
}

/** Ligne sans propriétaire (ni compte ni e-mail), ou appartenant au client (voir appartientAuClient). */
export function libreOuAuClient(u: { clientId?: string | null; email?: string | null }, clientId: string, email: string): boolean {
    if (!u.clientId && !String(u.email || '').trim()) return true
    return appartientAuClient(u, clientId, email)
}

/** Motif ILIKE exact de l'email, ou un motif qui ne correspond à rien. */
export function motifOuRien(email: string): string {
    return motifEmailExact(email) ?? '\u0000'
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function estUuid(v: unknown): v is string {
    return typeof v === 'string' && UUID_RE.test(v)
}
