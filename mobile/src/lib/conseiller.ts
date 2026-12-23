/* Conseiller du client : `advisor` de GET /api/mobile/dossiers (agent assigné au dossier le plus récent).
   Sans agent assigné, ou sans réponse : null, et l'écran écrit « Équipe RGB ». */

import { useCallback, useState } from 'react'
import { authHeaders } from '../config/api'
import { useAuth } from '../contexts/AuthContext'
import { fetchWithTimeout } from './fetch'
import { avecMemoire, cleDuClient, etatMemorise } from './memoire'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

export function useConseiller() {
    const { profile } = useAuth()
    const cle = cleDuClient(profile?.id, 'conseiller')
    const [lu, setLu] = useState<{ nom: string | null }>(() => etatMemorise(cle, { nom: null }))

    const charger = useCallback(async () => {
        if (!profile?.id) return
        /* L'agent assigné change rarement : une heure de fraîcheur. */
        await avecMemoire<{ nom: string | null }>(cle, async () => {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/dossiers`, { headers: { ...(await authHeaders()) }, timeoutMs: 10000 })
            if (!res.ok) throw new Error(`dossiers HTTP ${res.status}`)
            const json = await res.json() as { advisor?: { name?: string } | null }
            return { nom: json.advisor?.name?.trim() || null }
        }, v => setLu(v), { fraicheurMs: 60 * 60_000 })
    }, [cle, profile?.id])

    return { nom: lu.nom, charger }
}
