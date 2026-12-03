'use client'

// ══════════════════════════════════════════════════════════════
//  Photos en plein écran (appartements et bus, Séjours & navettes).
//  Sortie de FicheLogement le 03/12/2026 pour servir aussi aux bus :
//  défilement glissé, flèches du clavier, Échap ferme, focus gardé dans
//  la fenêtre. L'appelant rend le focus au bouton qui l'a ouverte.
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, type KeyboardEvent } from 'react'
import Image from 'next/image'
import { useReducedMotion } from 'framer-motion'
import { useTranslation } from '@/lib/translation'
import { Chevron, Croix } from '@/components/ui/pictos'
import { FOCUS } from './elements'

interface Props {
    photos: string[]
    index: number
    /** Texte de remplacement de la photo i. */
    alt: (i: number) => string
    onIndex: (i: number) => void
    onFermer: () => void
}

export default function GaleriePleinEcran({ photos, index, alt, onIndex, onFermer }: Props) {
    const { t } = useTranslation()
    const reduit = useReducedMotion()
    const zone = useRef<HTMLDivElement>(null)
    const bande = useRef<HTMLDivElement>(null)

    // Ouverture : sur la photo demandée.
    const depart = useRef(index)
    useEffect(() => { bande.current?.children[depart.current]?.scrollIntoView({ inline: 'start', block: 'nearest' }) }, [])

    const voir = (i: number) => {
        const n = Math.max(0, Math.min(photos.length - 1, i))
        bande.current?.children[n]?.scrollIntoView({ behavior: reduit ? 'auto' : 'smooth', inline: 'start', block: 'nearest' })
        onIndex(n)
    }

    const clavier = (e: KeyboardEvent) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); voir(index + 1); return }
        if (e.key === 'ArrowLeft') { e.preventDefault(); voir(index - 1); return }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onFermer(); return }
        if (e.key !== 'Tab' || !zone.current) return
        e.stopPropagation()
        const f = [...zone.current.querySelectorAll<HTMLElement>('button:not([disabled])')]
        if (!f.length) return
        const [premier, dernier] = [f[0], f[f.length - 1]]
        if (e.shiftKey && document.activeElement === premier) { e.preventDefault(); dernier.focus() }
        else if (!e.shiftKey && document.activeElement === dernier) { e.preventDefault(); premier.focus() }
    }

    return (
        <div ref={zone} role="dialog" aria-modal="true" aria-label={t('Photos en plein écran')} onKeyDown={clavier}
            className="fixed inset-0 z-[80] flex flex-col bg-rg-encre text-white">
            <div className="flex items-center justify-between px-4 py-3">
                <span className="text-[15px] tabular-nums" aria-live="polite">{index + 1} / {photos.length}</span>
                <button type="button" autoFocus onClick={onFermer} aria-label={t('Fermer le plein écran')} className={`flex h-11 w-11 items-center justify-center rounded-full border border-white/30 ${FOCUS}`}><Croix taille={18} /></button>
            </div>
            <div ref={bande} className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]" data-lenis-prevent
                onScroll={e => { const el = e.currentTarget; const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if (i !== index) onIndex(i) }}>
                {photos.map((src, i) => (
                    <div key={src + i} className="relative h-full w-full shrink-0 snap-start">
                        <Image src={src} alt={alt(i)} fill unoptimized sizes="100vw" className="object-contain" />
                    </div>
                ))}
            </div>
            {photos.length > 1 && (
                <div className="flex justify-center gap-3 py-4">
                    <button type="button" onClick={() => voir(index - 1)} disabled={index === 0} aria-label={t('Photo précédente')} className={`flex h-11 w-11 items-center justify-center rounded-full border border-white/30 disabled:opacity-35 ${FOCUS}`}><Chevron taille={16} className="rotate-90" /></button>
                    <button type="button" onClick={() => voir(index + 1)} disabled={index === photos.length - 1} aria-label={t('Photo suivante')} className={`flex h-11 w-11 items-center justify-center rounded-full border border-white/30 disabled:opacity-35 ${FOCUS}`}><Chevron taille={16} className="-rotate-90" /></button>
                </div>
            )}
        </div>
    )
}
