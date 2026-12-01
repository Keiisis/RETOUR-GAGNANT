import type { ReactNode } from 'react'
import { pageMeta, serviceLd, breadcrumbLd, ldJson } from '@/lib/seo'

// La page étant un composant client, ses métadonnées vivent ici (01/12/2026) :
// sans elles, elle héritait du canonical de /services.
const DESCRIPTION = "Votre demande déposée sur MyAfroOrigins n'avance plus ? Nous analysons votre situation et vous remettons une fiche claire : ce qui bloque, ce qui manque, par quoi commencer."

export const metadata = pageMeta("Récap de dossier MyAfroOrigins (gratuit) | Retour Gagnant", DESCRIPTION, "/services/recap-myafroorigins")

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <>
            {children}
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson([serviceLd("Récap de dossier MyAfroOrigins", DESCRIPTION, "/services/recap-myafroorigins"), breadcrumbLd([["Accueil", "/"], ["Services", "/services"], ["Récap de dossier MyAfroOrigins", "/services/recap-myafroorigins"]])]) }} />
        </>
    )
}
