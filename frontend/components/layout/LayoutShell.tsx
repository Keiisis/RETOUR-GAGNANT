'use client'

import { usePathname } from 'next/navigation'
import { MotionConfig } from 'framer-motion'
import Header from '@/components/layout/Header'
import Footer from '@/components/layout/Footer'
import AudioPlayer from '@/components/layout/AudioPlayer'
import ChatAssistant from '@/components/chat/ChatAssistant'
import CookieConsent from '@/components/layout/CookieConsent'
import Breadcrumbs from '@/components/layout/Breadcrumbs'
import { T } from '@/lib/translation'
import { CartDrawer } from '@/components/boutique/CartDrawer'
import { VisitorTracker } from '@/components/analytics/VisitorTracker'

// force : coquille publique rendue quoi qu'il arrive. app/en/layout.tsx la remet sous EnProvider,
// pour que l'en-tête et le pied soient eux aussi en anglais ; celle de la racine s'efface sous /en.
export function LayoutShell({ children, force = false }: { children: React.ReactNode; force?: boolean }) {
    const pathname = usePathname()

    // Les routes /admin, /agent, /client ont leurs propres layouts dédiés
    const isAdminRoute = pathname.startsWith('/admin')
    const isAgentRoute = pathname.startsWith('/agent')
    const isClientRoute = pathname.startsWith('/client')
    const isPortfolioRoute = pathname.startsWith('/portfolio')
    const isEnRoute = pathname === '/en' || pathname.startsWith('/en/')
    const isStandaloneRoute = isAdminRoute || isAgentRoute || isClientRoute || isPortfolioRoute || isEnRoute

    if (isStandaloneRoute && !force) {
        return <>{children}</>
    }

    // Routes publiques : Header + Footer + AudioPlayer + Chat (WhatsApp inclus) + Cookies.
    // MotionConfig « user » : toute animation framer-motion du site public suit le
    // réglage « réduire les animations » du visiteur (audit I7, 01/12/2026).
    return (
        <MotionConfig reducedMotion="user">
            {/* A11y : lien d'évitement (visible au focus clavier) */}
            <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[10000] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#008751] focus:text-white focus:font-bold focus:shadow-lg">
                <T>Aller au contenu</T>
            </a>
            <VisitorTracker />
            <Header />
            <AudioPlayer />
            <CartDrawer />
            <main id="contenu" tabIndex={-1} className="min-h-screen pt-20 outline-none">
                <Breadcrumbs />
                {children}
            </main>
            <ChatAssistant />
            <CookieConsent />
            <Footer />
        </MotionConfig>
    )
}

