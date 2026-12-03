'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Chevron } from '@/components/ui/pictos'
import { T, useTranslation } from '@/lib/translation'

// Libellés en casse de phrase (01/12/2026) ; les fiches de services ont leur nom réel.
const ROUTE_LABELS: Record<string, string> = {
    'services': 'Services',
    'a-propos': 'À propos',
    'contact': 'Contact',
    'blog': 'Blog',
    'rendez-vous': 'Rendez-vous',
    'faq': 'FAQ',
    'mentions-legales': 'Mentions légales',
    'confidentialite': 'Confidentialité',
    'conditions-generales': 'CGV',
    'evenements': 'Événements',
    'sejours': 'Séjours & navettes',
    'simulateur': 'Simulateur',
    'boutique': 'Boutique',
    'nationalite': 'Nationalité',
    'afro-descendants': 'Guide des Afro-descendants',
    'benin-citizenship-afro-descendants': 'Benin citizenship guide',
    'suivi-dossier': 'Suivi de dossier',
    'partenaires': 'Partenaires',
    'patrimoine': 'Patrimoine',
    'behanzin': 'Le roi Béhanzin',
    'mon-compte': 'Mon compte',
    'mes-donnees': 'Mes données',
    'devenir-partenaire': 'Devenir partenaire',
    'merci': 'Merci',
    'notre-histoire': 'Notre histoire',
    'nationalite-beninoise': 'Nationalité béninoise',
    'passeport': 'Passeport',
    'business': 'Création d’entreprise',
    'construction': 'Construction',
    'consultation-fa-racines': 'Consultation Fa et racines',
    'culture': 'Guide culturel',
    'investissement': 'Investissement',
    'langues-racines': 'Langues et racines',
    'permis-conduire': 'Permis de conduire',
    'recap-myafroorigins': 'Récap MyAfroOrigins',
    'recherche-ancestrale': 'Recherche ancestrale',
    'autres': 'Autres services',
    'logement': 'Logement',
    'programme': 'Programme national',
}

// Cible d'au moins 24 px de haut (WCAG 2.2), focus visible.
const LIEN = 'inline-flex min-h-6 items-center rounded px-1 transition-colors hover:text-rg-vert focus-visible:outline focus-visible:outline-2 focus-visible:outline-rg-vert'

export default function Breadcrumbs() {
    // Lors d'une régénération en arrière-plan (ISR), Next rend l'accueil sous le
    // chemin « /index » : sans cette normalisation, le serveur affichait
    // « Accueil › Index » et le navigateur rien, d'où une erreur d'hydratation
    // qui faisait redessiner toute la page (constaté en ligne le 01/12/2026).
    const pathname = usePathname().replace(/\/index$/, '') || '/'
    const { t } = useTranslation()

    // Don't show on homepage or admin routes
    if (pathname === '/' || pathname === '/en' || pathname.startsWith('/admin') || pathname.startsWith('/agent') || pathname.startsWith('/client') || pathname.startsWith('/ceo')) {
        return null
    }

    // Pages anglaises (app/en) : l'accueil est /en et « en » n'est pas une étape du fil
    const racine = pathname.startsWith('/en/') ? '/en' : ''
    const segments = pathname.slice(racine.length).split('/').filter(Boolean)
    if (segments.length === 0) return null

    return (
        <nav
            aria-label={t("Fil d'Ariane")}
            className="container mx-auto px-4 py-3"
        >
            <ol className="flex flex-wrap items-center gap-1 text-[13px] text-gray-600" itemScope itemType="https://schema.org/BreadcrumbList">
                <li className="flex items-center gap-1" itemProp="itemListElement" itemScope itemType="https://schema.org/ListItem">
                    <Link href={racine || '/'} className={LIEN} itemProp="item">
                        <span itemProp="name"><T>Accueil</T></span>
                    </Link>
                    <meta itemProp="position" content="1" />
                </li>

                {segments.map((segment, index) => {
                    const path = racine + '/' + segments.slice(0, index + 1).join('/')
                    const isLast = index === segments.length - 1
                    const brut = decodeURIComponent(segment).replace(/-/g, ' ')
                    const label = ROUTE_LABELS[segment] || brut.charAt(0).toUpperCase() + brut.slice(1)

                    return (
                        <li
                            key={path}
                            className="flex items-center gap-1"
                            itemProp="itemListElement"
                            itemScope
                            itemType="https://schema.org/ListItem"
                        >
                            <Chevron taille={12} className="-rotate-90 text-gray-400" />
                            {isLast ? (
                                <span className="max-w-[220px] truncate px-1 font-semibold text-gray-800" itemProp="name" aria-current="page">
                                    {t(label)}
                                </span>
                            ) : (
                                <Link href={path} className={`${LIEN} max-w-[220px] truncate`} itemProp="item">
                                    <span itemProp="name">{t(label)}</span>
                                </Link>
                            )}
                            <meta itemProp="position" content={String(index + 2)} />
                        </li>
                    )
                })}
            </ol>
        </nav>
    )
}
