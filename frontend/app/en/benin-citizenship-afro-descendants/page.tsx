// English guide "Benin citizenship for Afro-descendants" (03/12/2026), server-rendered:
// default text (lib/content/guideAfro.ts) overridden from the database, regenerated every 60 s at most.
import GuideAfro from '@/components/nationalite/GuideAfro'
import { DEFAULT_GUIDE_AFRO_EN, fusionGuide, type GuideAfroContent } from '@/lib/content/guideAfro'
import { lireContenuPage } from '@/lib/contenu-page'
import { articleLd, breadcrumbLd, faqLd, ldJson, pageMeta } from '@/lib/seo'

export const revalidate = 60

const PATH = '/en/benin-citizenship-afro-descendants'
const TITRE = 'Benin Citizenship for Afro-descendants: Complete Guide'
const DESCRIPTION = 'Afro-descendants: who qualifies for Benin citizenship under Law 2024-31, documents, steps on My Afro Origins, fee, timeline and what follows.'

export const metadata = { ...pageMeta(TITRE, DESCRIPTION, PATH), title: { absolute: TITRE } }

export default async function GuideAfroEnPage() {
    const c = fusionGuide(DEFAULT_GUIDE_AFRO_EN, await lireContenuPage<GuideAfroContent>('guide-afro-descendants-en'))
    const ld = [
        articleLd({ titre: c.titre, description: DESCRIPTION, path: PATH, publie: c.publie, modifie: c.maj, langue: 'en' }),
        faqLd(c.faq),
        breadcrumbLd([['Home', '/en'], ['Benin citizenship guide', PATH]]),
    ]
    return (
        <>
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(ld) }} />
            <GuideAfro c={c} en />
        </>
    )
}
