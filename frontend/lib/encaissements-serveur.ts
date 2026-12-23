// ══════════════════════════════════════════════════════════════
//  TOTAL ENCAISSÉ : lecture en base pour lib/encaissements (clôture, export
//  comptable, rapports), et taux de commission. Clé service : serveur seulement.
// ══════════════════════════════════════════════════════════════
import type { SupabaseClient } from '@supabase/supabase-js'
import { getRatesXOF } from '@/lib/server-rates'
import {
    encaissementsPeriode, type CommandeReglable, type EncaissementSaisi, type FactureEncaissable, type TauxXof,
} from '@/lib/encaissements'

const PAGE = 1000 // PostgREST ne rend pas plus de 1 000 lignes par requête

/** Toutes les lignes, page par page. Lève si une page est illisible : jamais un total partiel. */
export async function toutLire<T>(page: (de: number, a: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
    const lignes: T[] = []
    for (let de = 0; ; de += PAGE) {
        const { data, error } = await page(de, de + PAGE - 1)
        if (error) throw new Error(error.message)
        const lues = (data || []) as T[]
        lignes.push(...lues)
        if (lues.length < PAGE) return lignes
    }
}

/** Taux courants ; une devise inconnue lève (mieux vaut refuser que compter 1 $ pour 1 FCFA). */
export async function tauxServeur(): Promise<TauxXof> {
    const taux = await getRatesXOF()
    return devise => {
        if (!taux[devise]) throw new Error(`taux de change ${devise} indisponible`)
        return taux[devise]
    }
}

export interface FactureLue extends FactureEncaissable { agent_id: string | null }
export interface EncaissementLu extends EncaissementSaisi { type: string | null; agent_id: string | null }
export interface CommandeLue extends CommandeReglable { payment_method: string | null }

/** Tout ce que lib/encaissements doit lire, hors bornes de période. */
export async function lireEcritures(db: SupabaseClient) {
    const [factures, paiements, commandes, taux] = await Promise.all([
        toutLire<FactureLue>((de, a) => db.from('documents_financiers')
            .select('id, numero, type, status, total, total_tva, sous_total, remise, currency, exchange_rate_applied, created_at, paid_at, payment_method, payment_transaction_id, notes, agent_id, client_id, client_email, client_nom, client_prenom')
            .eq('type', 'facture').order('id').range(de, a)),
        toutLire<EncaissementLu>((de, a) => db.from('paiements_manuels')
            .select('id, document_id, montant, date_paiement, type, reference, notes, agent_id')
            .order('id').range(de, a)),
        toutLire<CommandeLue>((de, a) => db.from('orders')
            .select('id, amount, currency, payment_status, payment_method, created_at, transaction_id, shipping_zone, shipping_address')
            .eq('payment_status', 'completed').order('id').range(de, a)),
        tauxServeur(),
    ])
    return { factures, paiements, commandes, taux }
}

/** Total encaissé sur [start, end[. Lève si la base ou un taux est illisible. */
export async function lireEncaissements(db: SupabaseClient, start: Date, end: Date) {
    return encaissementsPeriode({ ...await lireEcritures(db), start, end })
}

/**
 * Taux de commission des agents [0..1] : celui de l'écran Paramètres ERP
 * (system_settings/comptabilite_erp), à défaut l'ancienne clé
 * settings.commission_rate, à défaut 10 %. 0 est un taux valide.
 */
export async function lireTauxCommission(db: SupabaseClient): Promise<number> {
    const [erp, ancien] = await Promise.all([
        db.from('system_settings').select('value').eq('id', 'comptabilite_erp').maybeSingle(),
        db.from('settings').select('value').eq('key', 'commission_rate').maybeSingle(),
    ])
    const erreur = erp.error || ancien.error
    if (erreur) throw new Error(`taux de commission illisible : ${erreur.message}`)
    const saisi = (erp.data?.value as { commission_rate?: unknown } | null | undefined)?.commission_rate
    const t = [saisi, ancien.data?.value].map(v => parseFloat(String(v ?? ''))).find(n => !isNaN(n)) ?? 0.10
    return Math.max(0, Math.min(1, t > 1 ? t / 100 : t))
}
