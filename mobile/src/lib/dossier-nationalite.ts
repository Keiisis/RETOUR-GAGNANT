/* Dossier de nationalité du client : lu à /api/mobile/dossiers à chaque ouverture
   de fiche (même mémoire « dossiers-affichage » que l'écran Démarches).
   Sans dossier : null. Hors ligne : dernière réponse connue. */

import { useFocusEffect } from '@react-navigation/native'
import { useCallback, useState } from 'react'
import { authHeaders } from '../config/api'
import { useAuth } from '../contexts/AuthContext'
import { fetchWithTimeout } from './fetch'
import { avecMemoire, cleDuClient, etatMemorise } from './memoire'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

/* `doc_key` / `libelle` : nom de la pièce donné par le serveur (absents d'un ancien serveur). */
export interface PieceDossier { id: string; file_name: string | null; created_at: string | null; doc_key?: string | null; libelle?: string }
export interface DossierLu { id: string; status: string; progress?: number; service_type: string; documents?: PieceDossier[] }

export const estDossierNationalite = (d: DossierLu) => /nationalit/i.test(d.service_type || '')

export function useDossierNationalite(): DossierLu | null {
    const { profile } = useAuth()
    const cle = cleDuClient(profile?.id, 'dossiers-affichage')
    const [dossiers, setDossiers] = useState<DossierLu[]>(() => etatMemorise<DossierLu[]>(cle, []))

    useFocusEffect(useCallback(() => {
        if (!profile) return
        void avecMemoire<DossierLu[]>(
            cle,
            async () => {
                const res = await fetchWithTimeout(`${API_BASE}/api/mobile/dossiers`, { timeoutMs: 10000, headers: { ...(await authHeaders()) } })
                const json = await res.json().catch(() => ({}))
                if (!res.ok || !Array.isArray(json.dossiers)) throw new Error(`dossiers HTTP ${res.status}`)
                return json.dossiers as DossierLu[]
            },
            liste => setDossiers(liste),
            { fraicheurMs: 0 },
        )
    }, [profile, cle]))

    return dossiers.find(estDossierNationalite) ?? null
}
