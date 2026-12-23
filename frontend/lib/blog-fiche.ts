// ══════════════════════════════════════════════════════════════
//  Fiche du retour (blog, 01/12/2026) : encadré facultatif d'un article,
//  déclaré dans le contenu markdown, sans colonne en base.
//
//      :::fiche
//      Date : 22 mai 2026
//      Lieu : Ouidah
//      Nom reçu : Kodjovi
//      :::
//
//  Une ligne = « Clé : valeur » (coupure au premier deux-points).
//  Les lignes sans valeur sont ignorées (champ vide = masqué).
//  Bloc absent ou mal fermé : pas de fiche et corps inchangé, pour ne
//  jamais avaler la suite de l'article.
// ══════════════════════════════════════════════════════════════

export type LigneFiche = { cle: string; valeur: string }

const OUVERTURE = /^:::\s*fiche\s*$/i
const FERMETURE = /^:::\s*$/

export function extraireFiche(contenu: string): { fiche: LigneFiche[] | null; corps: string } {
    const lignes = (contenu ?? '').replace(/\r\n?/g, '\n').split('\n')
    const debut = lignes.findIndex(l => OUVERTURE.test(l.trim()))
    if (debut === -1) return { fiche: null, corps: contenu ?? '' }
    const fin = lignes.findIndex((l, i) => i > debut && FERMETURE.test(l.trim()))
    if (fin === -1) return { fiche: null, corps: contenu }

    const fiche = lignes.slice(debut + 1, fin).flatMap(ligne => {
        const i = ligne.indexOf(':')
        if (i === -1) return []
        const cle = ligne.slice(0, i).trim()
        const valeur = ligne.slice(i + 1).trim()
        return cle && valeur ? [{ cle, valeur }] : []
    })
    const corps = [...lignes.slice(0, debut), ...lignes.slice(fin + 1)].join('\n')
    return { fiche: fiche.length ? fiche : null, corps }
}

/** Modèle inséré par le bouton « Fiche du retour » de l'éditeur (admin). */
export const MODELE_FICHE = '\n:::fiche\nDate : \nLieu : \nNom reçu : \nFamille : \nDémarche : \nAccompagné par : \n:::\n'
