/* Dossiers du client avec leurs pièces : lus à /api/mobile/dossiers à chaque ouverture de l'écran
   (même mémoire « dossiers-affichage » que Démarches). Hors ligne : dernière réponse connue.
   Aujourd'hui y lit les pièces qui manquent, les fiches de service le dossier de nationalité. */

import { useFocusEffect } from '@react-navigation/native'
import { useCallback, useState } from 'react'
import { authHeaders } from '../config/api'
import { useAuth } from '../contexts/AuthContext'
import { fetchWithTimeout } from './fetch'
import { avecMemoire, cleDuClient, etatMemorise } from './memoire'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

/* `doc_key` / `libelle` : nom de la pièce donné par le serveur (absents d'un ancien serveur). */
export interface PieceDossier { id: string; file_name: string | null; created_at: string | null; doc_key?: string | null; libelle?: string }
/** Absentes d'un ancien serveur. */
export interface PieceAttendue { doc_key: string; libelle: string; obligatoire: boolean; fournie: boolean }
export interface DossierLu { id: string; status: string; progress?: number; service_type: string; documents?: PieceDossier[]; pieces_attendues?: PieceAttendue[] }

export const estDossierNationalite = (d: DossierLu) => /nationalit/i.test(d.service_type || '')

export function useDossiersServeur(): DossierLu[] {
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

    return dossiers
}

export const useDossierNationalite = (): DossierLu | null => useDossiersServeur().find(estDossierNationalite) ?? null
