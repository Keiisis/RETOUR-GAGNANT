/* Propositions de séjour du client (GET /api/mobile/proposals) : une seule lecture et une seule mémoire
   pour Mes propositions, Démarches, Aujourd'hui et Compte. */

import { useCallback, useState } from 'react'
import { authHeaders } from '../config/api'
import { useAuth } from '../contexts/AuthContext'
import type { EtatStatut } from '../components/g/Badge'
import { fetchWithTimeout } from './fetch'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from './memoire'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

export type EtatProposition = 'nouvelle' | 'vue' | 'signee' | 'payee'

export interface Proposition {
    id: string; destination: string | null; start_date: string | null; end_date: string | null
    total_amount: number | null; currency: string | null; status: string | null; etat: EtatProposition
    sent_at: string | null; signed_at: string | null; created_at: string
}

const ETATS: Record<EtatProposition, { etat: EtatStatut; libelle: string }> = {
    nouvelle: { etat: 'attente', libelle: 'Nouvelle' },
    vue: { etat: 'avenir', libelle: 'Consultée' },
    signee: { etat: 'fait', libelle: 'Signée' },
    payee: { etat: 'fait', libelle: 'Réglée' },
}

/** Brouillon de l'agence : séjour demandé, proposition pas encore envoyée. */
export const enPreparation = (p: Proposition) => p.status === 'draft' && !p.signed_at
export const estEnvoyee = (p: Proposition) => p.status !== 'draft'
/** La route ne dit « payee » que si la proposition est AUSSI signée : un séjour réglé par lien sans signature resterait « Nouvelle ». */
export const statutProposition = (p: Proposition) => ETATS[p.status === 'paid' ? 'payee' : p.etat] ?? ETATS.nouvelle
/** Reçue, ni signée ni réglée : la réponse est attendue côté client. */
export const attendReponse = (p: Proposition) => estEnvoyee(p) && p.status !== 'paid' && (p.etat === 'nouvelle' || p.etat === 'vue')

export function usePropositions(fraicheurMs?: number) {
    const { profile } = useAuth()
    const cle = cleDuClient(profile?.id, 'propositions')
    const [propositions, setPropositions] = useState<Proposition[]>(() => etatMemorise<Proposition[]>(cle, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(cle))
    const [erreur, setErreur] = useState(false)

    const charger = useCallback(async () => {
        if (!profile?.id) { setChargement(false); return }
        const r = await avecMemoire<Proposition[]>(cle, async () => {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/proposals`, { headers: { ...(await authHeaders()) }, timeoutMs: 15000 })
            /* 401 / 500 : lever, sinon une liste VIDE remplacerait la mémoire. */
            if (!res.ok) throw new Error(`proposals HTTP ${res.status}`)
            const json = await res.json().catch(() => ({}))
            return Array.isArray(json.proposals) ? json.proposals : []
        }, liste => setPropositions(liste), { fraicheurMs })
        setErreur(!r.ok)
        setChargement(false)
    }, [cle, profile?.id, fraicheurMs])

    return { propositions, chargement, erreur, charger }
}
