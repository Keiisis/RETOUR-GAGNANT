'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '@/lib/translation'
import { typoFr } from '@/lib/titres-services'

export type TitreArticle = { id: string; texte: string }

/** Part lue du corps de l'article (0 à 1), d'après sa position dans la fenêtre. */
function progression(cible: HTMLElement | null): number {
    if (!cible) return 0
    const r = cible.getBoundingClientRect()
    return Math.min(1, Math.max(0, (window.innerHeight * 0.35 - r.top) / Math.max(1, r.height)))
}

/** Suit le défilement (une mise à jour par image) ; seuls transform et l'état actif changent. */
function useDefilement(maj: () => void) {
    const majRef = useRef(maj)
    useEffect(() => { majRef.current = maj })
    useEffect(() => {
        let image = 0
        const planifier = () => {
            cancelAnimationFrame(image)
            image = requestAnimationFrame(() => majRef.current())
        }
        planifier()
        window.addEventListener('scroll', planifier, { passive: true })
        window.addEventListener('resize', planifier)
        return () => {
            cancelAnimationFrame(image)
            window.removeEventListener('scroll', planifier)
            window.removeEventListener('resize', planifier)
        }
    }, [])
}

/** Barre de lecture : filet vert de 3 px sous l'en-tête du site. */
export function BarreLecture({ cibleId }: { cibleId: string }) {
    const barre = useRef<HTMLDivElement>(null)
    useDefilement(() => {
        if (barre.current) barre.current.style.transform = `scaleX(${progression(document.getElementById(cibleId))})`
    })
    return <div ref={barre} aria-hidden className="fixed inset-x-0 top-20 z-40 h-[3px] origin-left scale-x-0 bg-rg-vert" />
}

/** Sommaire collant (ordinateur) construit à partir des intertitres h2 de l'article. */
export function SommaireArticle({ titres, cibleId }: { titres: TitreArticle[]; cibleId: string }) {
    const { t: traduire } = useTranslation()
    const t = (x: string) => typoFr(traduire(x))
    const avance = useRef<HTMLSpanElement>(null)
    const [actif, setActif] = useState(titres[0]?.id ?? '')

    useDefilement(() => {
        if (avance.current) avance.current.style.transform = `scaleY(${progression(document.getElementById(cibleId))})`
        let courant = titres[0]?.id ?? ''
        for (const titre of titres) {
            const el = document.getElementById(titre.id)
            if (el && el.getBoundingClientRect().top < window.innerHeight * 0.4) courant = titre.id
        }
        setActif(courant)
    })

    return (
        <nav aria-labelledby="sommaire-titre">
            <h2 id="sommaire-titre" className="mb-3 text-[15px] font-semibold">{t('Dans cet article')}</h2>
            <div className="relative pl-4">
                <span aria-hidden className="absolute inset-y-0 left-0 w-px bg-slate-200" />
                <span ref={avance} aria-hidden className="absolute inset-y-0 left-0 w-0.5 origin-top scale-y-0 bg-rg-vert" />
                <ol className="grid gap-0.5">
                    {titres.map(titre => (
                        <li key={titre.id}>
                            <a
                                href={`#${titre.id}`}
                                aria-current={actif === titre.id ? 'location' : undefined}
                                className={`flex min-h-11 items-center rounded py-1 text-[15px] leading-snug transition-colors hover:text-rg-encre focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert ${actif === titre.id ? 'font-semibold text-rg-encre' : 'text-rg-ardoise'}`}
                            >
                                {t(titre.texte)}
                            </a>
                        </li>
                    ))}
                </ol>
            </div>
        </nav>
    )
}
