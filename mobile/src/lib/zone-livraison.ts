/* Zone de livraison déduite du PAYS choisi (barème du site : benin, afrique-ouest, europe, international).
   Seule la géographie est ici : les montants de livraison viennent toujours du serveur (devis). */

const sans = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, '’').trim().toLowerCase()

const AFRIQUE_OUEST = ['Togo', 'Nigeria', 'Ghana', 'Sénégal', 'Côte d’Ivoire', 'Burkina Faso', 'Mali', 'Niger', 'Guinée', 'Guinée-Bissau', 'Libéria', 'Sierra Leone', 'Gambie', 'Mauritanie', 'Cap-Vert']
const EUROPE = [
    'France', 'Allemagne', 'Belgique', 'Suisse', 'Pays-Bas', 'Italie', 'Espagne', 'Portugal', 'Royaume-Uni', 'Irlande', 'Luxembourg',
    'Autriche', 'Danemark', 'Suède', 'Norvège', 'Finlande', 'Pologne', 'Grèce', 'Roumanie', 'Hongrie', 'République tchèque',
]
const AUTRES = ['États-Unis', 'Canada', 'Brésil', 'Haïti', 'Jamaïque', 'Cameroun', 'Congo', 'Gabon', 'Maroc', 'Afrique du Sud', 'Chine', 'Émirats arabes unis']

export const PAYS_LIVRAISON = ['Bénin', ...AFRIQUE_OUEST, ...EUROPE, ...AUTRES].sort((a, b) => a.localeCompare(b, 'fr'))

export type ZoneLivraison = 'benin' | 'afrique-ouest' | 'europe' | 'international'

export function zoneDuPays(pays: string): ZoneLivraison | null {
    const p = sans(pays)
    if (!p) return null
    if (p === 'benin') return 'benin'
    if (AFRIQUE_OUEST.some(x => sans(x) === p)) return 'afrique-ouest'
    if (EUROPE.some(x => sans(x) === p)) return 'europe'
    return 'international'
}

export const LIBELLE_ZONE: Record<ZoneLivraison, string> = {
    benin: 'Bénin',
    'afrique-ouest': 'Afrique de l’Ouest',
    europe: 'Europe',
    international: 'International',
}
