// ══════════════════════════════════════════════════════════════
//  Mise en forme des titres et sous-titres de services (01/12/2026).
//
//  Les titres saisis dans l'admin ont une majuscule à chaque mot
//  (« Nationalité Béninoise », « Passeport & Documents »). Sur le site
//  ils s'affichent en casse de phrase, sans toucher à la base :
//  « Nationalité béninoise », « Passeport et documents ».
// ══════════════════════════════════════════════════════════════

// Noms propres et sigles qui gardent leur majuscule après le premier mot.
const NOMS_PROPRES = new Set([
    'Fa', 'Bokonon', 'Vodun', 'Bénin', 'Afrique', 'Cotonou', 'Ouidah', 'Abomey', 'Porto', 'Novo',
    'RCCM', 'IFU', 'SImAU', 'Retour', 'Gagnant', 'État',
])

// Mot en minuscule, sauf nom propre ou mot à majuscule interne (MyAfroOrigins).
const minuscule = (mot: string, initiale: string, suite: string) =>
    NOMS_PROPRES.has(mot) || /\p{Lu}/u.test(suite) ? mot : initiale.toLowerCase() + suite

export function titreService(titre: string): string {
    return titre
        .trim()
        .replace(/\s+&\s+/g, ' et ')
        .replace(/'/g, '’')
        // Toute majuscule de début de mot, sauf le tout premier caractère.
        .replace(/(?<=[\s’-])(\p{Lu})(\p{L}*)/gu, minuscule)
}

/** Espaces insécables avant : ; ? ! » et après « (le signe ne part pas seul à la ligne). */
export function typoFr(texte: string): string {
    return texte
        .replace(/\s+:/g, '\u00a0:')
        .replace(/\s+([;?!»])/g, '\u202f$1')
        .replace(/«\s+/g, '«\u202f')
}

export function sousTitreService(texte: string | null | undefined): string {
    return typoFr((texte ?? '')
        .trim()
        .replace(/'/g, '’')
        .replace(/\s+[—–]\s+/g, ', ')
        .replace(/\.$/, '')
        // Majuscule en milieu de phrase (« et Sécurisez ») ; après . ? ! elle reste.
        .replace(/(?<=\p{Ll},?\s)(\p{Lu})(\p{L}*)/gu, minuscule))
}
