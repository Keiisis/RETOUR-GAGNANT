import { supabase } from './supabase'
import { ENTETE_2FA, lirePreuve2FA } from '../lib/preuve-2fa'

// ══════════════════════════════════════════════════════════════
// En-tête d'authentification pour les appels à /api/mobile/*.
// Le backend dérive l'identité du client de ce jeton (anti-IDOR) :
// il n'accepte plus un client_id fourni en clair dans la requête.
// Compte protégé par la 2FA : la preuve signée part avec (X-RGB-2FA).
// ══════════════════════════════════════════════════════════════
export async function authHeaders(): Promise<Record<string, string>> {
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) return {}
        const entetes: Record<string, string> = { Authorization: `Bearer ${session.access_token}` }
        const preuve = await lirePreuve2FA()
        if (preuve && preuve.uid === session.user.id) entetes[ENTETE_2FA] = preuve.jeton
        return entetes
    } catch {
        return {}
    }
}
