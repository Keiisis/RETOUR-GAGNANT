// ══════════════════════════════════════════════════════════════
// Envoi de notifications push via l'API Expo Push.
// Utilisé par /api/notifications/push (déclenché quand une notification
// est créée pour un client qui a un token push enregistré).
// ══════════════════════════════════════════════════════════════

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send'

export interface PushPayload {
    title: string
    body: string
    data?: Record<string, unknown>
    /** Canal Android (réglable par le client dans son téléphone). Absent du téléphone : canal de repli. */
    channelId?: string
    /** Boutons de l'alerte : « message » porte « Répondre » (déclaré par l'app). */
    categoryId?: string
    /** Pastille de l'icône : nombre d'alertes non lues. */
    badge?: number
}

/** `perimes` : téléphones où l'app n'est plus installée, à oublier. */
export interface ResultatPush { envoyes: number; perimes: string[] }

const isExpoToken = (t: string) => /^ExponentPushToken\[.+\]$/.test(t) || /^ExpoPushToken\[.+\]$/.test(t)

/* Mêmes canaux que l'app (mobile/src/lib/alertes.ts). */
const CANAUX: Record<string, string> = {
    message: 'messages',
    dossier: 'dossiers', service: 'dossiers', genealogie: 'dossiers', proposition: 'dossiers', devis: 'dossiers',
    rdv: 'rendez-vous', 'rendez-vous': 'rendez-vous', appointment: 'rendez-vous', event: 'rendez-vous',
    facture: 'paiements', paiement: 'paiements', payment: 'paiements', commande: 'paiements', order: 'paiements',
}
export const canalAlerte = (type: string) => CANAUX[type] ?? 'default'

/**
 * Envoie une notification push à un ou plusieurs tokens Expo.
 * Best-effort : ne jette jamais. Un envoi compte seulement si Expo l'a accepté (ticket « ok »).
 */
export async function sendExpoPush(tokens: string[], payload: PushPayload): Promise<ResultatPush> {
    const valid = [...new Set(tokens.filter(Boolean).filter(isExpoToken))]
    const resultat: ResultatPush = { envoyes: 0, perimes: [] }

    // Expo accepte jusqu'à 100 messages par requête
    for (let i = 0; i < valid.length; i += 100) {
        const chunk = valid.slice(i, i + 100)
        const messages = chunk.map(to => ({
            to,
            title: payload.title,
            body: payload.body,
            sound: 'default',
            priority: 'high',
            data: payload.data || {},
            channelId: payload.channelId || 'default',
            ...(payload.categoryId ? { categoryId: payload.categoryId } : {}),
            ...(typeof payload.badge === 'number' ? { badge: payload.badge } : {}),
        }))
        try {
            const res = await fetch(EXPO_PUSH_URL, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(messages),
            })
            if (!res.ok) {
                console.warn('[push] Expo a répondu', res.status, (await res.text()).slice(0, 200))
                continue
            }
            // Un ticket par message, dans le même ordre.
            const { data } = await res.json() as { data?: Array<{ status: string; message?: string; details?: { error?: string } }> }
            ;(data ?? []).forEach((ticket, n) => {
                if (ticket.status === 'ok') resultat.envoyes++
                else if (ticket.details?.error === 'DeviceNotRegistered') resultat.perimes.push(chunk[n])
                else console.warn('[push] alerte refusée :', ticket.details?.error || ticket.message)
            })
        } catch (e) {
            console.warn('[push] Erreur réseau Expo:', e instanceof Error ? e.message : e)
        }
    }
    return resultat
}
