/* Table de décision du verrou de paiement. Pure : ni réseau, ni stockage, ni React, donc exécutable telle
   quelle sous Node. Seule la réponse du serveur (GET /api/mobile/paiements/etat, ou celle qui solde la
   cible) entre ici ; le verrou ne se lève nulle part ailleurs. */

/** Réponse `etat` du serveur. */
export type EtatServeur = 'paye' | 'a_regulariser' | 'attente' | 'refuse' | 'impaye'
/** Ce que l'app a pu lire : l'état, une session refusée (401), ou rien d'exploitable (404, 5xx, réseau, corps illisible). */
export type Lecture = EtatServeur | 'session' | 'injoignable'
/** paye et nouvel_essai lèvent le verrou ; attente et a_regulariser le gardent. */
export type Decision = 'paye' | 'nouvel_essai' | 'attente' | 'a_regulariser'

/** Tentative sans transaction : le serveur peut dire « impayé » avant que le débit ne lui parvienne. */
export const DELAI_NOUVEL_ESSAI_MS = 30 * 60_000

const ETATS: readonly string[] = ['paye', 'a_regulariser', 'attente', 'refuse', 'impaye'] satisfies EtatServeur[]

/** GET /api/mobile/paiements/etat. */
export function lectureEtat(statut: number, corps: unknown): Lecture {
    if (statut === 401) return 'session'
    const etat = (corps as { etat?: unknown } | null)?.etat
    return statut === 200 && typeof etat === 'string' && ETATS.includes(etat) ? (etat as EtatServeur) : 'injoignable'
}

/** Réponse à l'envoi de la transaction (verify, billet, document) ; null = elle ne tranche pas, lire l'état. */
export function lectureEnvoi(statut: number, corps: unknown): Lecture | null {
    const j = (corps ?? {}) as { success?: unknown; ok?: unknown; pending?: unknown; code?: unknown; sejour?: unknown }
    if (statut === 401) return 'session'
    if (statut === 202 || j.pending === true) return 'attente'
    /* `ok` : réponse de la route des billets. */
    if (statut === 200 && (j.success === true || j.ok === true)) return j.sejour === 'a_regulariser' ? 'a_regulariser' : 'paye'
    if (j.code === 'PAIEMENT_REFUSE') return 'refuse'
    return null
}

export function decider(
    verrou: { transaction_id: string; etat: 'verification' | 'a_regulariser' },
    ageMs: number,
    lecture: Lecture,
): Decision {
    switch (lecture) {
        case 'paye': return 'paye'
        case 'refuse': return 'nouvel_essai'
        case 'a_regulariser': return 'a_regulariser'
        case 'attente': return 'attente'
        /* Avec une transaction, un débit a pu avoir lieu : « impayé » ne suffit pas à rouvrir le paiement. */
        case 'impaye': return !verrou.transaction_id && ageMs > DELAI_NOUVEL_ESSAI_MS ? 'nouvel_essai' : 'attente'
        case 'session':
        case 'injoignable': return verrou.etat === 'a_regulariser' ? 'a_regulariser' : 'attente'
    }
}
