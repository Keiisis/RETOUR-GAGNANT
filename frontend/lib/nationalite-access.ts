// ══════════════════════════════════════════════════════════════
//  Accès ADMIN à l'onglet DEMANDES DE NATIONALITÉ.
//
//  Les agents ont une vue réduite de l'onglet. L'agent désigné ici reçoit
//  l'interface admin complète (lecture, édition, création, suppression,
//  invitations, réinitialisation des pièces) : Michael, depuis le 04/12/2026.
//  Il remplace Nadjath TIAMIOU, dont le compte est désactivé et l'accès
//  retiré le même jour (décision de Kevin).
//
//  Pour ouvrir l'accès à un autre agent un jour : ajouter son id ici.
// ══════════════════════════════════════════════════════════════

/** Agent(s) ayant les droits admin sur l'onglet Nationalité. */
export const NATIONALITE_AGENT_IDS = [
    '0dacc58c-abb9-4303-8ddf-9da38b6b247f', // Michael RGB (michael29.rgb@gmail.com), remplaçant de Nadjath
]

export function isNationaliteAgent(userId?: string | null): boolean {
    return !!userId && NATIONALITE_AGENT_IDS.includes(userId)
}
