import { Suspense } from 'react'
import { ClientReturnBanner } from '@/components/shared/ClientReturnBanner'
import { pageMeta } from '@/lib/seo'
import { NATIONALITE_DESCRIPTION, NATIONALITE_TITRE } from './meta'

// Titre absolu : sans le suffixe « | Retour Gagnant Bénin » du modèle, il reste sous 60 caractères.
export const metadata = { ...pageMeta(NATIONALITE_TITRE, NATIONALITE_DESCRIPTION, '/nationalite'), title: { absolute: NATIONALITE_TITRE } }

export default function NationaliteLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <Suspense fallback={null}>
                <ClientReturnBanner />
            </Suspense>
            {children}
        </>
    )
}
