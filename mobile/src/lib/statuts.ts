/* ═══════════════════════════════════════════════════════════
   Statuts : COPIE des valeurs de frontend/lib/constants/statuts.ts
   (référence unique admin/agent/API). Copie et non import : le mobile
   ne dépend pas du code du site. Toute évolution se fait des deux côtés.
═══════════════════════════════════════════════════════════ */

/** dossier_tracking.statut (valeurs réellement stockées). */
export const DOSSIER_STATUTS = ['reception', 'verification', 'traitement', 'validation', 'finalisation', 'termine', 'annule'] as const
export type DossierStatut = typeof DOSSIER_STATUTS[number]

/** Dossier encore ouvert = ni terminé ni annulé. */
export const DOSSIER_STATUTS_ACTIFS: DossierStatut[] = ['reception', 'verification', 'traitement', 'validation', 'finalisation']

/** Valeurs historiques encore écrites par d'anciens chemins → valeur canonique. */
export const DOSSIER_ALIAS: Record<string, DossierStatut> = {
    en_cours: 'traitement',
    en_attente: 'reception',
    soumis: 'reception',
    verifie: 'verification',
    completed: 'termine',
}

/** Statuts d'affichage mobile (dossiers.status) : les 6 étapes du site + annulé. */
export type DossierMobileStatut = 'soumis' | 'verifie' | 'traitement' | 'validation' | 'finalisation' | 'termine' | 'annule'

/** Parcours affiché au client : DOSSIER_PARCOURS du site (6 étapes, Finalisation incluse). */
export const ETAPES_MOBILE: Exclude<DossierMobileStatut, 'annule'>[] = ['soumis', 'verifie', 'traitement', 'validation', 'finalisation', 'termine']
export const MOT_ETAPE: Record<DossierMobileStatut, string> = {
    soumis: 'Réception', verifie: 'Vérification', traitement: 'Traitement', validation: 'Validation',
    finalisation: 'Finalisation', termine: 'Terminé', annule: 'Annulé',
}

/** Ce que l'étape veut dire pour le client, en une phrase vraie quel que soit le service. */
const PHRASE_ETAPE: Record<DossierMobileStatut, string> = {
    soumis: 'Votre dossier est bien arrivé', verifie: 'Nous vérifions vos pièces', traitement: 'Votre dossier avance',
    validation: 'La dernière validation est en cours', finalisation: 'Votre dossier est presque prêt',
    termine: 'Votre dossier est finalisé', annule: 'Ce dossier a été annulé',
}
/** Seule la nationalité (passeport inclus) passe par l'administration pendant le traitement. */
export const phraseEtape = (s: DossierMobileStatut, service?: string | null) =>
    s === 'traitement' && /nationalit|passeport/i.test(service || '') ? 'L’administration étudie votre dossier' : PHRASE_ETAPE[s]

/** Progression (%) écrite par le site pour « finalisation » (DOSSIER_PROGRESSION du site). */
const PROGRESSION_FINALISATION = 95

/** dossier_tracking.statut → statut d'affichage mobile (DOSSIER_VERS_MOBILE du web). */
export const DOSSIER_VERS_MOBILE: Record<DossierStatut, DossierMobileStatut> = {
    reception: 'soumis',
    verification: 'verifie',
    traitement: 'traitement',
    validation: 'validation',
    finalisation: 'finalisation',
    termine: 'termine',
    annule: 'annule',
}

/** Statut brut (canonique OU historique) → statut d'affichage mobile. */
export function statutDossierMobile(v: string | null | undefined): DossierMobileStatut {
    const s = String(v || '')
    const canon = (DOSSIER_STATUTS as readonly string[]).includes(s) ? (s as DossierStatut) : DOSSIER_ALIAS[s]
    return canon ? DOSSIER_VERS_MOBILE[canon] : 'soumis'
}

/* /api/mobile/dossiers renvoie « validation » pour finalisation (DOSSIER_VERS_MOBILE
   du site) mais garde la progression écrite par le site : 95 % = finalisation, aucun
   autre statut n'écrit cette valeur. Sans cette lecture, la 5e étape ne s'afficherait jamais. */
export function statutAffiche(v: string | null | undefined, progression?: number | null): DossierMobileStatut {
    const s = statutDossierMobile(v)
    return s === 'validation' && typeof progression === 'number' && progression >= PROGRESSION_FINALISATION ? 'finalisation' : s
}

/** rdv_requests.statut (validé serveur par /api/rdv/[id]). */
export const RDV_STATUTS = ['en_attente', 'confirme', 'annule', 'termine'] as const
export type RdvStatut = typeof RDV_STATUTS[number]

/** nationality_applications.status (colonne `status`, pas `statut`). */
export const NATIONALITE_STATUTS = ['revue_myafro', 'brouillon', 'soumis', 'en_traitement', 'verification', 'approuve', 'rejete'] as const
export type NationaliteStatut = typeof NATIONALITE_STATUTS[number]
