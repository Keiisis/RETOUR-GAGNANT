'use client'

import { useCallback, useSyncExternalStore } from 'react'

// Requête média lue sans setState dans un effet (01/12/2026). Côté serveur et
// pendant l'hydratation : false, donc même HTML partout ; mise à jour ensuite.
export function useMediaQuery(query: string): boolean {
    const abonner = useCallback((prevenir: () => void) => {
        const mql = window.matchMedia(query)
        mql.addEventListener('change', prevenir)
        return () => mql.removeEventListener('change', prevenir)
    }, [query])
    return useSyncExternalStore(abonner, () => window.matchMedia(query).matches, () => false)
}

export function useIsMobile() {
    return useMediaQuery('(max-width: 768px)')
}

export function usePrefersReducedMotion() {
    return useMediaQuery('(prefers-reduced-motion: reduce)')
}
