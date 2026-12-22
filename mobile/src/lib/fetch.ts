import { CODE_2FA_REQUISE, signalerDefi2FA } from './preuve-2fa'

/**
 * fetchWithTimeout : wraps fetch with an AbortController so requests can't hang forever.
 *
 * On unreliable mobile networks (or when EXPO_PUBLIC_API_URL points to a host
 * that no longer exists, e.g. a stale dev IP), a plain `fetch()` will keep the
 * UI spinning indefinitely. This helper bounds every request to a max duration.
 *
 * Throws an Error with `name === 'AbortError'` on timeout.
 *
 * 401 { code: '2FA_REQUISE' } : le serveur exige le second facteur ; l'écran
 * de défi est rouvert (AuthContext écoute signalerDefi2FA).
 */
export async function fetchWithTimeout(
    input: string,
    init?: RequestInit & { timeoutMs?: number }
): Promise<Response> {
    const { timeoutMs = 10000, ...rest } = init || {}
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
        const res = await fetch(input, { ...rest, signal: controller.signal })
        if (res.status === 401) {
            res.clone().json()
                .then((j: { code?: unknown }) => { if (j?.code === CODE_2FA_REQUISE) signalerDefi2FA() })
                .catch(() => { /* corps non JSON : rien à signaler */ })
        }
        return res
    } finally {
        clearTimeout(timer)
    }
}

/** 403 du site : jeton valide mais compte sans e-mail (le dossier ne se rattache jamais à l'e-mail du corps). */
export const CODE_COMPTE_SANS_EMAIL = 'COMPTE_SANS_EMAIL'
/** 409 de /api/checkout : la proposition (ou une commande de cette proposition) est déjà payée. */
export const CODE_DEJA_PAYEE = 'DEJA_PAYEE'
/** Titre d'un refus COMPTE_SANS_EMAIL : aucun paiement n'a eu lieu, ce n'est pas un « paiement non abouti ». */
export const TITRE_COMPTE_SANS_EMAIL = 'Adresse e-mail requise'

/**
 * Refus du site sur les routes à preuve mobile (checkout, verify, proposal-paid, nationalité,
 * récap, logement, séjours, dossiers) : phrase française à passer à `t()`, ou null.
 * 2FA_REQUISE : l'écran de code est déjà rouvert par fetchWithTimeout.
 */
export function phraseRefus(statut: number, code?: unknown): string | null {
    /* Aucune route ne permet à l'app d'ajouter un e-mail (EditProfil l'affiche en lecture seule). */
    if (code === CODE_COMPTE_SANS_EMAIL) return 'Votre compte n’a pas d’adresse e-mail. Contactez l’agence pour ajouter un e-mail.'
    if (code === 'TRANSACTION_AUTRE_SERVICE') return 'Ce paiement ne correspond pas à ce service.'
    if (code === 'TRANSACTION_DEJA_UTILISEE') return 'Ce paiement a déjà servi à un autre règlement.'
    if (code === CODE_DEJA_PAYEE) return 'Cette proposition est déjà réglée.'
    if (code === 'ARTICLE_REQUIS') return 'Ajoutez un article à votre panier pour commander.'
    if (statut === 401) return code === CODE_2FA_REQUISE
        ? 'Saisissez votre code de sécurité pour continuer.'
        : 'Session expirée. Reconnectez-vous.'
    if (statut === 403) return 'Ce paiement ne correspond pas à votre compte.'
    if (statut === 429) return 'Trop d’essais. Réessayez dans quelques minutes.'
    return null
}
