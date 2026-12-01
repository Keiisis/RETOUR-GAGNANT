import type { ReactNode } from 'react'
import { pageMeta, serviceLd, breadcrumbLd, ldJson } from '@/lib/seo'

export const metadata = pageMeta("Logement au Bénin depuis l'étranger : Programme 20 000 logements | Retour Gagnant", "Acheter ou louer un logement au Bénin depuis l'étranger : nous montons votre dossier pour le Programme national des 20 000 logements, sans déplacement.", "/services/logement")

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <>
            {children}
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson([serviceLd("Logement au Bénin pour la diaspora", "Acheter ou louer un logement au Bénin depuis l'étranger : nous montons votre dossier pour le Programme national des 20 000 logements, sans déplacement.", "/services/logement"), breadcrumbLd([["Accueil","/"],["Services","/services"],["Logement","/services/logement"]])]) }} />
        </>
    )
}
