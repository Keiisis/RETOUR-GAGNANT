/* Ce que le client peut faire d'un devis ou d'une facture : calculé par le SERVEUR
   (GET /api/mobile/invoices/[id]/payer), jamais déduit ici du statut. */

import { authHeaders } from '../config/api'
import { fetchWithTimeout } from './fetch'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

export interface Reglement {
    peut_signer: boolean
    peut_payer: boolean
    deja_paye_xof: number
    reste_xof: number
    lien_public: string | null
}

/** null = lecture impossible (réseau, session) : l'appelant le dit, il n'invente pas de droit. */
export async function lireReglement(id: string): Promise<Reglement | null> {
    try {
        const res = await fetchWithTimeout(
            `${API_BASE}/api/mobile/invoices/${id}/payer`,
            { timeoutMs: 10000, headers: { ...(await authHeaders()) } },
        )
        const json = await res.json().catch(() => null)
        return res.ok && json ? (json as Reglement) : null
    } catch { return null }
}
