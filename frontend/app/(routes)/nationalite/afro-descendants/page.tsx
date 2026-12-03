// Guide FR « Nationalité béninoise des Afro-descendants » (03/12/2026), rendu
// côté serveur : texte par défaut (lib/content/guideAfro.ts) complété par la
// base, page régénérée au plus toutes les 60 s.
import GuideAfro from '@/components/nationalite/GuideAfro'
import { DEFAULT_GUIDE_AFRO_FR, fusionGuide, type GuideAfroContent } from '@/lib/content/guideAfro'
import { lireContenuPage } from '@/lib/contenu-page'
import { articleLd, breadcrumbLd, faqLd, ldJson, pageMeta } from '@/lib/seo'

export const revalidate = 60

const PATH = '/nationalite/afro-descendants'
const TITRE = 'Nationalité béninoise des Afro-descendants : le guide'
const DESCRIPTION = 'Afro-descendants : qui peut demander la nationalité béninoise (loi 2024-31), pièces, étapes sur My Afro Origins, frais, délai et suite du certificat.'

export const metadata = { ...pageMeta(TITRE, DESCRIPTION, PATH), title: { absolute: TITRE } }

export default async function GuideAfroPage() {
    const c = fusionGuide(DEFAULT_GUIDE_AFRO_FR, await lireContenuPage<GuideAfroContent>('guide-afro-descendants'))
    const ld = [
        articleLd({ titre: c.titre, description: DESCRIPTION, path: PATH, publie: c.publie, modifie: c.maj, langue: 'fr' }),
        faqLd(c.faq),
        breadcrumbLd([['Accueil', '/'], ['Nationalité', '/nationalite'], ['Guide des Afro-descendants', PATH]]),
    ]
    return (
        <>
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(ld) }} />
            <GuideAfro c={c} />
        </>
    )
}
