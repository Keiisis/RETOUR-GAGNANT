'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useTranslation } from '@/lib/translation'
import { typoFr } from '@/lib/titres-services'
import { nomRubrique } from '@/components/blog/rubriques'

export type ResumeArticle = {
    id: string
    title: string
    slug: string
    excerpt?: string | null
    cover_image?: string | null
    category?: string | null
    created_at: string
}

// Sommaire en colonnes séparées par des filets de 1 px : horizontaux sous 1024 px,
// verticaux entre les 3 colonnes au-delà (et horizontaux entre deux rangées).
export const GRILLE_SOMMAIRE = 'grid sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-3 lg:gap-x-0'
export const CELLULE_SOMMAIRE = 'border-t border-slate-200 py-8 lg:border-t-0 lg:px-8 lg:[&:nth-child(3n+1)]:pl-0 lg:[&:nth-child(3n)]:pr-0 lg:[&:not(:nth-child(3n+1))]:border-l lg:[&:nth-child(n+4)]:border-t'

export function dateArticle(val: string, mois: 'long' | 'short' = 'long'): string {
    const d = new Date(val)
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: mois, year: 'numeric' })
}

/** Article du sommaire : vignette, titre, puis ligne d'infos (rubrique, date) sous le titre. */
export default function CarteArticle({ article, chapo = false, sizes = '(min-width: 1024px) 340px, (min-width: 640px) 45vw, 100vw' }: { article: ResumeArticle; chapo?: boolean; sizes?: string }) {
    const { t: traduire } = useTranslation()
    const t = (x: string) => typoFr(traduire(x))
    const rubrique = nomRubrique(article.category)
    const date = dateArticle(article.created_at)

    return (
        <article className="group grid content-start gap-3">
            {article.cover_image && (
                <Link href={`/blog/${article.slug}`} tabIndex={-1} aria-hidden className="relative block aspect-[3/2] overflow-hidden rounded-2xl">
                    <Image src={article.cover_image} alt="" fill sizes={sizes} className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]" />
                </Link>
            )}
            <h3 className="font-display text-[1.375rem] font-semibold leading-[1.15] tracking-[-0.015em] [text-wrap:balance]">
                <Link href={`/blog/${article.slug}`} className="inline-flex min-h-11 items-center rounded hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert">
                    {t(article.title)}
                </Link>
            </h3>
            {chapo && article.excerpt && <p className="line-clamp-3 text-base leading-relaxed text-rg-ardoise">{t(article.excerpt)}</p>}
            {(rubrique || date) && (
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-[15px] text-rg-ardoise">
                    {rubrique && <span className="font-semibold text-rg-vert-fonce">{t(rubrique)}</span>}
                    {date && <time dateTime={article.created_at}>{date}</time>}
                </p>
            )}
        </article>
    )
}
