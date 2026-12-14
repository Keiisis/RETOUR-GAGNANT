import type { MetadataRoute } from 'next'
import { PAGES_EN, langues } from '@/lib/seo'
import { lireContenuPage, lireLignes } from '@/lib/contenu-page'
import { lireServices } from '@/lib/services-catalogue'
import { DEFAULT_GUIDE_AFRO_EN, DEFAULT_GUIDE_AFRO_FR, type GuideAfroContent } from '@/lib/content/guideAfro'

const BASE_URL = 'https://www.retourgagnantbenin.bj'

type Frequence = NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>

// Pages fixes : [chemin, fréquence, priorité].
const PAGES: Array<[string, Frequence, number]> = [
    ['/', 'weekly', 1],
    ['/nationalite', 'monthly', 0.9],
    ['/nationalite/afro-descendants', 'monthly', 0.9],
    ['/services', 'weekly', 0.9],
    ['/a-propos', 'monthly', 0.7],
    ['/contact', 'monthly', 0.7],
    ['/blog', 'daily', 0.8],
    ['/rendez-vous', 'monthly', 0.8],
    ['/simulateur', 'monthly', 0.7],
    ['/notre-histoire', 'monthly', 0.6],
    ['/patrimoine', 'monthly', 0.6],
    ['/histoires', 'monthly', 0.6],
    ['/histoires/behanzin', 'monthly', 0.6],
    ['/evenements', 'weekly', 0.6],
    ['/boutique', 'weekly', 0.6],
    ['/partenaires', 'monthly', 0.5],
    ['/suivi-dossier', 'monthly', 0.5],
    ['/faq', 'monthly', 0.6],
    ['/mentions-legales', 'yearly', 0.3],
    ['/confidentialite', 'yearly', 0.3],
    ['/conditions-generales', 'yearly', 0.3],
]

// Pages de services : chemin -> slug dans la table services (nationalite-beninoise = 'nationalite-vip').
const SERVICES: Record<string, string> = {
    'nationalite-beninoise': 'nationalite-vip',
    'passeport': 'passeport',
    'recap-myafroorigins': 'recap-myafroorigins',
    'recherche-ancestrale': 'recherche-ancestrale',
    'consultation-fa-racines': 'consultation-fa-racines',
    'langues-racines': 'langues-racines',
    'permis-conduire': 'permis-conduire',
    'logement': 'logement',
    'business': 'business',
    'culture': 'culture',
    'construction': 'construction',
    'investissement': 'investissement',
    'sejours': 'sejours',
    'autres': 'autres',
}

const date = (v: unknown): Date | null => {
    const d = typeof v === 'string' ? new Date(v) : null
    return d && !Number.isNaN(d.getTime()) ? d : null
}

// Sitemap statique : calculé à la compilation. lastModified = date réelle quand
// la base en a une (updated_at, date de mise à jour du guide), sinon la date de
// la compilation, la même pour toutes ces pages (plus de new Date() par entrée).
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const compilation = new Date()
    const [services, posts, guideFr, guideEn] = await Promise.all([
        lireServices(),
        lireLignes<{ slug: string; updated_at: string | null; created_at: string }>('blog_posts', 'slug, updated_at, created_at', { egal: ['is_published', true], tri: ['created_at', false] }),
        lireContenuPage<GuideAfroContent>('guide-afro-descendants'),
        lireContenuPage<GuideAfroContent>('guide-afro-descendants-en'),
    ])
    const majService = new Map(services.map(s => [String(s.slug), date(s.updated_at)]))
    const majGuide = date(guideFr?.maj ?? DEFAULT_GUIDE_AFRO_FR.maj)
    const majGuideEn = date(guideEn?.maj ?? DEFAULT_GUIDE_AFRO_EN.maj)

    const fixes: MetadataRoute.Sitemap = PAGES.map(([chemin, changeFrequency, priority]) => ({
        url: BASE_URL + (chemin === '/' ? '' : chemin),
        lastModified: (chemin === '/nationalite/afro-descendants' && majGuide) || compilation,
        changeFrequency,
        priority,
    }))

    const pagesServices: MetadataRoute.Sitemap = Object.entries(SERVICES).map(([chemin, slug]) => ({
        url: `${BASE_URL}/services/${chemin}`,
        lastModified: majService.get(slug) || compilation,
        changeFrequency: 'monthly',
        priority: 0.8,
    }))

    const pagesBlog: MetadataRoute.Sitemap = posts.map(post => ({
        url: `${BASE_URL}/blog/${post.slug}`,
        lastModified: date(post.updated_at) || date(post.created_at) || compilation,
        changeFrequency: 'monthly',
        priority: 0.6,
    }))

    // Versions anglaises (app/en) : même date que la page française correspondante.
    const parUrl = new Map([...fixes, ...pagesServices].map(e => [e.url, e.lastModified]))
    const pagesEn: MetadataRoute.Sitemap = Object.entries(PAGES_EN).map(([fr, en]) => ({
        url: BASE_URL + en,
        lastModified: (en === '/en/benin-citizenship-afro-descendants' && majGuideEn) || parUrl.get(BASE_URL + (fr === '/' ? '' : fr)) || compilation,
        changeFrequency: 'monthly',
        priority: 0.8,
    }))

    // hreflang FR/EN sur les pages traduites (accueil compris : app/page.tsx ne les déclare pas dans le <head>)
    return [...fixes, ...pagesServices, ...pagesEn, ...pagesBlog].map(entree => {
        const languages = langues(entree.url.slice(BASE_URL.length) || '/', BASE_URL)
        return languages ? { ...entree, alternates: { languages } } : entree
    })
}
