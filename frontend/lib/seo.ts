import type { Metadata } from 'next'

export const SITE = {
    base: 'https://www.retourgagnantbenin.bj',
    name: 'Retour Gagnant Bénin',
    ogImage: '/images/hero-bg.jpg',
}

// Pages traduites en anglais (app/en) : chemin français -> chemin anglais.
export const PAGES_EN: Record<string, string> = {
    '/': '/en',
    '/services/nationalite-beninoise': '/en/benin-citizenship',
    '/services/passeport': '/en/benin-passport',
    '/services/recherche-ancestrale': '/en/benin-ancestry',
    '/services/business': '/en/start-a-business-in-benin',
    '/nationalite/afro-descendants': '/en/benin-citizenship-afro-descendants',
}
export const cheminEn = (fr: string): string | null => PAGES_EN[fr] ?? null
export const cheminFr = (en: string): string | null => Object.keys(PAGES_EN).find(fr => PAGES_EN[fr] === en) ?? null

// hreflang d'une page traduite (chemin FR ou EN), préfixé par `base` (URL absolue pour le sitemap).
export function langues(path: string, base = '') {
    const fr = PAGES_EN[path] ? path : cheminFr(path)
    if (!fr) return undefined
    return { fr: base + fr, en: base + PAGES_EN[fr], 'x-default': base + fr }
}

// Métadonnées per-page (titre, description, canonical, Open Graph, Twitter).
// Pages de PAGES_EN (FR comme EN) : hreflang ajoutés d'office ; pages /en : locale en_US.
export function pageMeta(title: string, description: string, path: string, image?: string): Metadata {
    const url = SITE.base + path
    const img = image || SITE.ogImage
    const languages = langues(path)
    return {
        // Titre déjà suffixé « | Retour Gagnant » : absolu, sinon le modèle du
        // layout ajoutait « | Retour Gagnant Bénin » une seconde fois.
        title: /Retour Gagnant/.test(title) ? { absolute: title } : title,
        description,
        alternates: languages ? { canonical: path, languages } : { canonical: path },
        openGraph: {
            title,
            description,
            url,
            siteName: SITE.name,
            type: 'website',
            locale: cheminFr(path) ? 'en_US' : 'fr_FR',
            images: [{ url: img, width: 1200, height: 630, alt: title }],
        },
        twitter: { card: 'summary_large_image', title, description, images: [img] },
    }
}

// Même entité que l'Organization du layout racine (@id) : Google relie les deux.
const ORG = {
    '@type': 'Organization',
    '@id': `${SITE.base}/#organization`,
    name: SITE.name,
    url: SITE.base,
    logo: `${SITE.base}/icons/icon-512.png`,
    areaServed: 'BJ',
}

// Donnée structurée : Service (page de service).
export function serviceLd(name: string, description: string, path: string) {
    return {
        '@context': 'https://schema.org',
        '@type': 'Service',
        name,
        description,
        provider: ORG,
        areaServed: { '@type': 'Country', name: 'Bénin' },
        url: SITE.base + path,
    }
}

// Donnée structurée : WebPage (page éditoriale / marketing).
export function webPageLd(name: string, description: string, path: string) {
    return {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name,
        description,
        url: SITE.base + path,
        isPartOf: { '@type': 'WebSite', name: SITE.name, url: SITE.base },
        publisher: ORG,
    }
}

// Donnée structurée : fil d'Ariane.
export function breadcrumbLd(items: Array<[string, string]>) {
    return {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: items.map(([name, path], i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name,
            item: SITE.base + path,
        })),
    }
}

// Donnée structurée : FAQPage (à partir d'une liste {q, r}).
export function faqLd(items: Array<{ q: string; r: string }>) {
    return {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: items.map((f) => ({
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: { '@type': 'Answer', text: f.r },
        })),
    }
}

// Donnée structurée : Article (guide), daté ; auteur et éditeur = l'agence.
export function articleLd(a: { titre: string; description: string; path: string; publie: string; modifie: string; langue: string }) {
    return {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: a.titre,
        description: a.description,
        datePublished: a.publie,
        dateModified: a.modifie,
        inLanguage: a.langue,
        mainEntityOfPage: SITE.base + a.path,
        author: ORG,
        publisher: ORG,
    }
}

// Sérialise un ou plusieurs objets JSON-LD pour un <script>. « < » échappé
// (doc Next, guide JSON-LD) : un texte saisi dans l'admin ne peut pas fermer la balise.
export function ldJson(objs: object[]): string {
    return JSON.stringify(objs.length === 1 ? objs[0] : objs).replace(/</g, '\\u003c')
}
