import type { ReactNode } from 'react'
import { pageMeta, serviceLd, breadcrumbLd, ldJson } from '@/lib/seo'

export const metadata = pageMeta("Nationalité béninoise des Afro-descendants | Retour Gagnant", "Afro-descendants : nous montons et suivons votre demande de nationalité béninoise (loi 2024-31) sur My Afro Origins. Accompagnement gratuit.", "/services/nationalite-beninoise")

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <>
            {children}
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson([serviceLd("Nationalité béninoise", "Afro-descendants : nous montons et suivons votre demande de nationalité béninoise (loi 2024-31) sur My Afro Origins. Accompagnement gratuit.", "/services/nationalite-beninoise"), breadcrumbLd([["Accueil","/"],["Services","/services"],["Nationalité béninoise","/services/nationalite-beninoise"]])]) }} />
        </>
    )
}
