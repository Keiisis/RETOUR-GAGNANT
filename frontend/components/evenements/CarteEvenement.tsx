'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useTranslation } from '@/lib/translation'
import { typoFr } from '@/lib/titres-services'
import { type Evenement, nomCategorie, dateCourte, prixFcfa } from '@/components/evenements/evenement'

/** Carte d'événement : photo au ratio commun 4:3, titre, puis infos sous le titre. */
export default function CarteEvenement({ evt, sizes = '(min-width: 1024px) 360px, (min-width: 640px) 45vw, 100vw' }: { evt: Evenement; sizes?: string }) {
    const { t: traduire } = useTranslation()
    const t = (x: string) => typoFr(traduire(x))
    const categorie = nomCategorie(evt.category)
    const date = dateCourte(evt.start_date)
    const prix = evt.price_standard > 0
        ? (evt.price_vip > evt.price_standard ? `${t('À partir de')} ${prixFcfa(evt.price_standard)}` : prixFcfa(evt.price_standard))
        : t('Gratuit')

    return (
        <Link href={`/evenements/${evt.slug}`} className="group grid content-start gap-4 rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rg-vert">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-rg-foret">
                {evt.cover_image_url && (
                    <Image src={evt.cover_image_url} alt="" fill sizes={sizes} className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]" />
                )}
            </div>
            <div className="grid gap-2">
                <h3 className="font-display text-2xl font-semibold leading-[1.1] tracking-[-0.015em] [text-wrap:balance] group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4">
                    {t(evt.title)}
                </h3>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-[15px] text-rg-ardoise">
                    {categorie && <span className="font-semibold text-rg-vert-fonce">{t(categorie)}</span>}
                    {date && <span className="font-semibold text-rg-encre">{date}</span>}
                    {evt.location && <span>{t(evt.location)}</span>}
                    <span>{prix}</span>
                </p>
            </div>
        </Link>
    )
}
