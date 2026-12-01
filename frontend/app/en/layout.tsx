import type { Metadata } from 'next'
import { EnProvider } from '@/lib/translation/EnProvider'
import { LayoutShell } from '@/components/layout/LayoutShell'
import { SITE } from '@/lib/seo'

// Version anglaise indexable : rendue en anglais côté serveur (dictionnaire statique).
// <html lang="fr"> reste statique (le rendre dynamique forcerait un rendu à chaque visite) : lang="en" porte sur ce conteneur.
// openGraph remplace celui de la racine (fusion superficielle) : repris en entier, locale anglaise.
export const metadata: Metadata = {
    openGraph: {
        type: 'website',
        locale: 'en_US',
        siteName: SITE.name,
        images: [{ url: SITE.ogImage, width: 1200, height: 630, alt: SITE.name }],
    },
}

export default function EnLayout({ children }: { children: React.ReactNode }) {
    return (
        <div lang="en">
            <EnProvider>
                <LayoutShell force>{children}</LayoutShell>
            </EnProvider>
        </div>
    )
}
