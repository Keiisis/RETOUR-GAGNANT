// ══════════════════════════════════════════════════════════════
//  TOTAL ENCAISSÉ D'UNE PÉRIODE : calcul unique, en XOF.
//  Module PUR (navigateur et serveur). Lecture en base : lib/encaissements-serveur.
//
//  Trois sources, chaque encaissement compté une fois :
//   1. encaissements saisis (paiements_manuels), à leur date_paiement ;
//   2. factures payées SANS aucun encaissement saisi, à leur date de paiement
//      (paid_at, à défaut created_at), voir facturesPayeesEnLigne ;
//   3. commandes réglées SANS facture ni encaissement correspondant, à leur
//      date de création (orders n'a pas de date de paiement).
//
//  Avant (22/12/2026) : la clôture ne lisait que la source 1 ; le tableau de
//  bord ajoutait TOUTES les commandes réglées à leurs propres factures.
//
//  Période : [start, end[ en UTC, comme le verrou de clôture (lib/comptaLock).
// ══════════════════════════════════════════════════════════════
import { facturesPayeesEnLigne, type FecDoc } from '@/lib/fec-syscohada'

export interface FactureEncaissable extends FecDoc {
    payment_transaction_id?: string | null
    notes?: string | null
    agent_id?: string | null
}

export interface EncaissementSaisi {
    id: string
    document_id?: string | null
    /** Toujours en XOF : la table n'a pas de devise, l'écran convertit à la saisie. */
    montant: number
    date_paiement: string
    reference?: string | null
    notes?: string | null
    agent_id?: string | null
}

export interface CommandeReglable {
    id: string
    amount: number
    currency?: string | null
    payment_status: string
    created_at: string
    transaction_id?: string | null
    shipping_zone?: string | null
    /** Zone « proposal » : identifiant de la proposition (voir /api/checkout). */
    shipping_address?: string | null
}

/** XOF pour 1 unité de la devise. */
export type TauxXof = (devise: string) => number

/** Bornes UTC d'un mois « AAAA-MM » : [start, end[. */
export function bornesMois(periode: string): { start: Date; end: Date } {
    const [y, m] = periode.split('-').map(Number)
    return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)) }
}

/** Montant en XOF, arrondi au franc : taux figé sur le document s'il existe, sinon taux courant. */
export function enXof(montant: unknown, devise: string | null | undefined, taux: TauxXof, fige?: unknown): number {
    const n = Number(montant) || 0
    const cur = String(devise || 'XOF').toUpperCase()
    if (cur === 'XOF' || cur === 'FCFA') return Math.round(n)
    // 1 est la valeur par défaut de la colonne exchange_rate_applied : pas un taux figé.
    const t = Number(fige) > 0 && Number(fige) !== 1 ? Number(fige) : taux(cur)
    return Math.round(n * t)
}

const extraire = (notes: string | null | undefined, motif: RegExp) => String(notes || '').match(motif)?.[1] || ''

/** `reference` d'un encaissement de proposition qui ne porte pas la transaction (lib/proposal-classify). */
const SANS_TRANSACTION = new Set(['', 'Lien de paiement'])

/**
 * Commandes réglées que rien d'autre ne comptabilise. Une commande est déjà
 * comptabilisée par une facture ou un encaissement qui porte :
 *   · sa transaction : colonne payment_transaction_id (depuis le 19/08/2026),
 *     ligne « Transaction: » des notes (depuis l'origine), ou `reference` ;
 *   · sa référence : ligne « Commande: XXXXXXXX » des notes, écrite depuis
 *     l'origine par les deux seuls auteurs de factures de commande
 *     (checkout/verify et lib/erp-invoice) ;
 *   · sa proposition, si l'écriture n'a pas de transaction propre. Une AUTRE
 *     transaction = second débit réel : la commande compte.
 */
export function commandesSansFacture<C extends CommandeReglable>(
    commandes: C[], factures: FactureEncaissable[], paiements: EncaissementSaisi[],
): C[] {
    const transactions = new Set<string>()
    const references = new Set<string>()
    const propositions = new Set<string>()
    for (const f of factures) {
        if (f.type !== 'facture') continue
        const tx = f.payment_transaction_id || extraire(f.notes, /Transaction:[ \t]*(\S+)/)
        transactions.add(tx)
        references.add(extraire(f.notes, /Commande:\s*([0-9a-f]{8})/i).toUpperCase())
        if (!tx) propositions.add(extraire(f.notes, /Proposal:\s*([0-9a-f-]{12})/i).toLowerCase())
    }
    for (const p of paiements) {
        const ref = String(p.reference || '').trim()
        transactions.add(ref)
        if (SANS_TRANSACTION.has(ref)) propositions.add(extraire(p.notes, /\[PROP:([0-9a-f-]{12})\]/i).toLowerCase())
    }
    for (const s of [transactions, references, propositions]) s.delete('')

    return commandes.filter(c => c.payment_status === 'completed'
        && !transactions.has(String(c.transaction_id || '').trim())
        && !references.has(c.id.slice(0, 8).toUpperCase())
        && !(c.shipping_zone === 'proposal' && propositions.has(String(c.shipping_address || '').slice(0, 12).toLowerCase())))
}

/** `agent` : celui de l'encaissement, à défaut celui de son document (un paiement en ligne est inscrit sans agent). */
export type LigneEncaissee<P, F, C> = { date: string; xof: number; agent: string | null } & (
    | { nature: 'paiement'; source: P }
    | { nature: 'facture'; source: F }
    | { nature: 'commande'; source: C })

export interface Encaissements<P, F, C> {
    /** Une ligne par encaissement compté : leur somme est le total. */
    lignes: LigneEncaissee<P, F, C>[]
    paiements: P[]
    facturesEnLigne: F[]
    commandesSansFacture: C[]
    /** Encaissements saisis + factures : base des commissions d'agents. */
    facturation: number
    /** facturation + commandes sans facture. */
    total: number
}

/**
 * Total encaissé sur [start, end[.
 * `factures` et `paiements` : TOUTES les lignes, pas seulement celles de la
 * période. Une facture payée ce mois-ci peut porter un encaissement d'un autre
 * mois, et la facture d'une commande naître après elle.
 */
export function encaissementsPeriode<P extends EncaissementSaisi, F extends FactureEncaissable, C extends CommandeReglable>(
    { paiements, factures, commandes, start, end, taux }: { paiements: P[]; factures: F[]; commandes: C[]; start: Date; end: Date; taux: TauxXof },
): Encaissements<P, F, C> {
    const dedans = (d: string) => { const t = new Date(d); return t >= start && t < end }
    const avecPaiement = new Set(paiements.map(p => p.document_id).filter((x): x is string => !!x))

    const saisis = paiements.filter(p => dedans(p.date_paiement))
    const enLigne = facturesPayeesEnLigne(factures, avecPaiement, start, end)
    const orphelines = commandesSansFacture(commandes.filter(c => dedans(c.created_at)), factures, paiements)

    const agentDuDocument = new Map(factures.map(f => [f.id, f.agent_id]))
    const lignes: LigneEncaissee<P, F, C>[] = [
        ...saisis.map(p => ({ nature: 'paiement' as const, date: p.date_paiement, xof: enXof(p.montant, 'XOF', taux), agent: p.agent_id || agentDuDocument.get(p.document_id || '') || null, source: p })),
        ...enLigne.map(f => ({ nature: 'facture' as const, date: f.paid_at || f.created_at, xof: enXof(f.total, f.currency, taux, f.exchange_rate_applied), agent: f.agent_id || null, source: f })),
        ...orphelines.map(c => ({ nature: 'commande' as const, date: c.created_at, xof: enXof(c.amount, c.currency, taux), agent: null, source: c })),
    ]
    const somme = (l: typeof lignes) => l.reduce((s, x) => s + x.xof, 0)
    return {
        lignes, paiements: saisis, facturesEnLigne: enLigne, commandesSansFacture: orphelines,
        facturation: somme(lignes.filter(l => l.nature !== 'commande')),
        total: somme(lignes),
    }
}
