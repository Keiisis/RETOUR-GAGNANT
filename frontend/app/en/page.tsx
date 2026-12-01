import { pageMeta } from '@/lib/seo'

export { default } from '../page'

// Même rythme que l'accueil français (services et textes du hero lus côté serveur).
export const revalidate = 60

export const metadata = pageMeta(
    'Retour Gagnant Bénin: Premium Support for the Diaspora',
    'Beninese citizenship, housing, business creation, investment: Retour Gagnant Bénin supports the diaspora in their return to Benin.',
    '/en',
)
