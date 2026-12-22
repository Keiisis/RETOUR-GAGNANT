/* Devis et factures du client : un seul producteur, partagé par « Factures et devis »
   et par « À faire de votre côté » (Aujourd'hui), pour que les deux annoncent la
   même chose. Source : /api/mobile/invoices (inchangé). Un devis et une facture
   sont le même objet en base (documents_financiers, colonne `type`). */

import { authHeaders } from '../config/api'
import { fetchWithTimeout } from './fetch'
import { cleDuClient } from './memoire'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

export type TypeDoc = 'facture' | 'devis'

export interface Invoice {
    id: string
    type?: TypeDoc
    invoice_ref: string
    numero?: string | null
    order_id?: string | null
    dossier_id?: string | null
    customer_name: string
    /** Montant lu à l'API ; absent ou illisible = « Prix indisponible ». */
    amount: number | null
    currency: string
    description: string | null
    status: string
    /** Statut d'origine du panel : « envoye », « signe », « accepte »… */
    raw_status?: string | null
    issued_at: string
    paid_at: string | null
    signed_at?: string | null
    validite?: string | null
    sent_to_email: boolean
    pdf_url: string | null
    items: unknown
}

export const cleDocuments = (idClient?: string | null) => cleDuClient(idClient, 'documents-affichage')

/** Une réponse en erreur LÈVE : la liste affichée n'est jamais remplacée par du vide. */
export async function lireDocumentsServeur(): Promise<Invoice[]> {
    const res = await fetchWithTimeout(
        `${API_BASE}/api/mobile/invoices`,
        { timeoutMs: 10000, headers: { ...(await authHeaders()) } },
    )
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json().catch(() => ({}))
    const f: Invoice[] = (data.invoices || []).map((d: Invoice) => ({ ...d, type: d.type || 'facture' }))
    const dv: Invoice[] = (data.devis || []).map((d: Invoice) => ({ ...d, type: 'devis' as const }))
    return [...f, ...dv]
}

/** À traiter = ce que la personne peut encore faire (signer, payer). */
export function estATraiter(d: Invoice): boolean {
    if (d.type === 'devis') {
        const brut = String(d.raw_status || '').toLowerCase()
        if (brut === 'envoye' || (!brut && !d.signed_at)) return true
        if ((brut === 'accepte' || brut === 'signe' || d.signed_at) && d.status !== 'paid') return true
        return false
    }
    return d.status === 'pending'
}

/** Devis de recherche ancestrale (source unique : fiche du service et racine Démarches). */
export const estDevisRA = (d: Invoice) => d.type === 'devis' && /ancestr/i.test(`${d.description ?? ''} ${d.invoice_ref}`)

/** Devis envoyé et pas encore signé. */
export function estADevisSigner(d: Invoice): boolean {
    if (d.type !== 'devis') return false
    const brut = String(d.raw_status || '').toLowerCase()
    return brut === 'envoye' || (!brut && !d.signed_at)
}
