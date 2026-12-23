'use client'

import { Suspense } from 'react'
import Script from 'next/script'
import { MaintenanceGuard } from '@/components/boutique/MaintenanceGuard'
import { ClientReturnBanner } from '@/components/shared/ClientReturnBanner'

export default function BoutiqueLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return (
        <>
            {/* Kkiapay Widget SDK : afterInteractive pour être dispo avant le premier clic */}
            <Script
                src="https://cdn.kkiapay.me/k.js"
                strategy="afterInteractive"
                onError={() => console.warn('[Kkiapay] Échec chargement k.js : sera rechargé à la demande')}
            />

            {/* FedaPay Checkout.js SDK : afterInteractive (lazyOnload trop tardif → init échoue) */}
            <Script
                src="https://cdn.fedapay.com/checkout.js?v=1.1.7"
                strategy="afterInteractive"
            />

            {/* Stripe.js SDK : afterInteractive pour PaymentModal et CartCheckoutModal */}
            <Script
                src="https://js.stripe.com/v3/"
                strategy="afterInteractive"
            />

            {/* Bannière retour espace client (si ?back=/client/* présent) */}
            <Suspense fallback={null}>
                <ClientReturnBanner />
            </Suspense>

            <MaintenanceGuard>
                {children}
            </MaintenanceGuard>

            {/* Panier : le panneau est déjà rendu par LayoutShell pour tout le site
                (un second exemplaire ici ouvrait deux panneaux superposés). Le bouton
                flottant est remplacé par la barre du panier du catalogue (MiniPanier). */}
        </>
    )
}
