/* ═══════════════════════════════════════════════════════════
   PRIX DES SERVICES : décision de Kevin (17/12/2026).
   L'application affiche les prix EXACTS lus en base, via l'API ; AUCUN montant
   n'est écrit dans le code. Ordre de lecture :
     1. l'API (GET /api/services/<slug>, table `services`) ;
     2. le dernier catalogue connu, gardé en mémoire (hors ligne) ;
     3. sinon « Prix indisponible » : on n'invente rien, on ne devine rien.
   ═══════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react'
import { fetchWithTimeout } from './fetch'
import { avecMemoire, lireMemoire } from './memoire'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

export interface OptionPrix { label: string; price: string }

export interface ServiceBase {
    slug: string
    title: string
    subtitle: string
    /** Prix tel que saisi en base (`price_display`) ; null = non saisi. */
    prix: string | null
    options: OptionPrix[]
    description: string | null
    features: string[]
    documents: string[]
}

export type EtatPrix = 'lecture' | 'lu' | 'indisponible'

const cle = (slug: string) => `service-base:${slug}`

/** Ligne de la table `services` (réponse de l'API ou de Supabase) vers le modèle de l'app. */
export function normaliserService(s: Record<string, unknown>, slug?: string): ServiceBase {
    const texte = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
    const options = Array.isArray(s.pricing_options)
        ? (s.pricing_options as unknown[]).flatMap((o): OptionPrix[] => {
            const r = o as Record<string, unknown>
            const label = texte(r?.label)
            const price = texte(r?.price)
            return label && price ? [{ label, price }] : []
        })
        : []
    const chaines = (v: unknown) => (Array.isArray(v) ? (v as unknown[]).filter((x): x is string => typeof x === 'string' && !!x.trim()) : [])
    return {
        slug: String(slug ?? s.slug ?? ''),
        title: texte(s.title) ?? '',
        subtitle: texte(s.subtitle) ?? '',
        prix: texte(s.price_display) ?? texte(s.price),
        options,
        description: texte(s.description),
        features: chaines(s.features),
        documents: chaines(s.documents),
    }
}

/** Le service et son prix, lus à l'API puis au dernier catalogue connu. */
export function useServiceBase(slug: string): { service: ServiceBase | null; etat: EtatPrix; relire: () => void } {
    const [service, setService] = useState<ServiceBase | null>(() => lireMemoire<ServiceBase>(cle(slug)))
    const [etat, setEtat] = useState<EtatPrix>(() => (lireMemoire<ServiceBase>(cle(slug)) ? 'lu' : 'lecture'))
    const [n, setN] = useState(0)

    useEffect(() => {
        if (!slug) return undefined
        let vivant = true
        void avecMemoire<ServiceBase>(
            cle(slug),
            async () => {
                const r = await fetchWithTimeout(`${API_BASE}/api/services/${encodeURIComponent(slug)}`, { timeoutMs: 10000 })
                if (!r.ok) throw new Error(`HTTP ${r.status}`)
                const j = await r.json().catch(() => null)
                return j?.service ? normaliserService(j.service as Record<string, unknown>, slug) : null
            },
            (v) => { if (vivant) { setService(v); setEtat('lu') } },
            { fraicheurMs: 0 },
        ).then((r) => {
            if (vivant && !r.ok && !lireMemoire<ServiceBase>(cle(slug))) setEtat('indisponible')
        })
        return () => { vivant = false }
    }, [slug, n])

    return { service, etat, relire: () => setN(v => v + 1) }
}

/** Prix à afficher pour un service : la valeur de la base, ou rien. */
export function prixAffiche(s: ServiceBase | null): string | null {
    return s?.prix ?? null
}
