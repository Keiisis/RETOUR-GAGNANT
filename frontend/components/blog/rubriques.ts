// Rubriques du blog (clés enregistrées par l'admin) et service lié à un article.

export const RUBRIQUES: { cle: string; nom: string }[] = [
    { cle: 'citoyennete', nom: 'Citoyenneté' },
    { cle: 'investissement', nom: 'Investissement' },
    { cle: 'immobilier', nom: 'Immobilier' },
    { cle: 'culture', nom: 'Culture' },
    { cle: 'business', nom: 'Business' },
]

/** Nom affiché d'une rubrique ; « general » ou rubrique vide : rien. */
export function nomRubrique(cle?: string | null): string {
    return RUBRIQUES.find(r => r.cle === cle)?.nom ?? ''
}

export type ServiceLie = { nom: string; href: string; icone: string; gratuit?: boolean; guide?: string }

// Premier motif trouvé dans le titre, les sujets ou la rubrique de l'article.
const SERVICES: (ServiceLie & { motif: RegExp })[] = [
    { motif: /nationalit|citoyennet|naturalis|afro-?descendan/i, nom: 'Nationalité béninoise', href: '/services/nationalite-beninoise', icone: '/assets/icones/mini/icone_Nationalite_Beninoise.webp', gratuit: true, guide: '/nationalite/afro-descendants' },
    { motif: /entreprise|business/i, nom: 'Création d’entreprise', href: '/services/business', icone: '/assets/icones/mini/icone_Creation_d_Entreprise.webp' },
    { motif: /investiss/i, nom: 'Investissement', href: '/services/investissement', icone: '/assets/icones/mini/icone_Investissement.webp' },
    { motif: /immobili|logement/i, nom: 'Logement', href: '/services/logement', icone: '/assets/icones/mini/icone_Acheter_ou_louer.webp' },
    { motif: /cultur/i, nom: 'Guide culturel', href: '/services/culture', icone: '/assets/icones/mini/icone_Guide_culturel.webp' },
]

export function serviceLie(article: { title?: string | null; tags?: string[] | null; category?: string | null }): ServiceLie | null {
    const texte = [article.title, ...(article.tags ?? []), article.category].filter(Boolean).join(' ')
    const trouve = SERVICES.find(s => s.motif.test(texte))
    if (!trouve) return null
    const { nom, href, icone, gratuit, guide } = trouve
    return { nom, href, icone, gratuit, guide }
}
