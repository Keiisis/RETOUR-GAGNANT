import type { ReactNode } from 'react'
import { pageMeta, serviceLd, breadcrumbLd, ldJson } from '@/lib/seo'

export const metadata = pageMeta("Passeport béninois des Afro-descendants | Retour Gagnant", "Afro-descendants : le passeport béninois est inclus dans la demande de nationalité béninoise ; l’État le remet lors de la cérémonie officielle.", "/services/passeport")

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <>
            {children}
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson([serviceLd("Passeport", "Afro-descendants : le passeport béninois est inclus dans la demande de nationalité béninoise ; l’État le remet lors de la cérémonie officielle.", "/services/passeport"), breadcrumbLd([["Accueil","/"],["Services","/services"],["Passeport","/services/passeport"]])]) }} />
        </>
    )
}
