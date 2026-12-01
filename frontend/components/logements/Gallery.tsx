'use client'

import { useEffect, useState } from 'react'
import useEmblaCarousel from 'embla-carousel-react'
import { useTranslation } from '@/lib/translation'
import { Chevron } from '@/components/ui/pictos'

// Galerie photo Embla : swipe tactile, flèches, pastilles. Sans photo
// exploitable : simple fond neutre.
export default function Gallery({ images, alt }: { images: string[]; alt: string }) {
    const { t } = useTranslation()
    const [ref, embla] = useEmblaCarousel({ loop: true, align: 'center' })
    const [sel, setSel] = useState(0)
    const [broken, setBroken] = useState<Set<number>>(new Set())

    // Suit la photo affichée (la galerie démarre sur la première : sel = 0).
    useEffect(() => {
        if (!embla) return
        const surSelection = () => setSel(embla.selectedScrollSnap())
        embla.on('select', surSelection)
        return () => { embla.off('select', surSelection) }
    }, [embla])

    const usable = images.filter((_, i) => !broken.has(i))
    if (usable.length === 0) {
        return <div className="w-full h-full bg-slate-100" />
    }

    return (
        <div className="relative w-full h-full group">
            <div className="overflow-hidden h-full" ref={ref}>
                <div className="flex h-full">
                    {images.map((src, i) => (
                        <div key={i} className="relative flex-[0_0_100%] h-full">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={src} alt={`${alt} ${i + 1}`} className="w-full h-full object-cover" onError={() => setBroken(p => new Set(p).add(i))} />
                        </div>
                    ))}
                </div>
            </div>
            {images.length > 1 && (
                <>
                    <button type="button" onClick={() => embla?.scrollPrev()} aria-label={t('Précédent')} className="left-3 absolute top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-slate-800 hover:bg-white transition-opacity opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert"><Chevron className="rotate-90" /></button>
                    <button type="button" onClick={() => embla?.scrollNext()} aria-label={t('Suivant')} className="right-3 absolute top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-slate-800 hover:bg-white transition-opacity opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert"><Chevron className="-rotate-90" /></button>
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
                        {images.map((_, i) => <button type="button" key={i} onClick={() => embla?.scrollTo(i)} aria-label={t('Photo {n}', { n: i + 1 })} aria-current={i === sel} className={`h-2 rounded-full transition-colors motion-reduce:transition-none ${i === sel ? 'w-6 bg-white' : 'w-2 bg-white/55'}`} />)}
                    </div>
                </>
            )}
        </div>
    )
}
