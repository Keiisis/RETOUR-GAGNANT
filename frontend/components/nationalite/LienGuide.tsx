'use client'

// Renvoi vers le guide des Afro-descendants (maillage interne, 03/12/2026).
// Pages anglaises (/en/…) : texte anglais et guide anglais.
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslation } from '@/lib/translation'
import { typoFr } from '@/lib/titres-services'
import { Fleche } from '@/components/ui/pictos'

export const GUIDE_FR = '/nationalite/afro-descendants'
export const GUIDE_EN = '/en/benin-citizenship-afro-descendants'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'

/** `nu` : sans conteneur centré (le parent fournit largeur et marges). */
export default function LienGuide({ nu = false }: { nu?: boolean }) {
    const en = usePathname()?.startsWith('/en') ?? false
    const { t: traduire } = useTranslation()
    const t = (x: string) => typoFr(traduire(x))
    const bloc = (
        <div className="flex flex-col gap-4 border-y border-slate-200 py-8 md:flex-row md:items-center md:justify-between md:gap-10">
            <div>
                <h2 className="font-display text-2xl font-semibold leading-tight tracking-[-0.01em]">
                    {en ? 'Benin citizenship for Afro-descendants' : t('Nationalité béninoise des Afro-descendants')}
                </h2>
                <p className="mt-2 max-w-[40rem] text-base leading-relaxed text-slate-600">
                    {en
                        ? 'Who qualifies under Law 2024-31, the documents, the steps on My Afro Origins, the fee and the timeline.'
                        : t('Qui peut demander selon la loi 2024-31, les pièces, les étapes sur My Afro Origins, les frais et le délai.')}
                </p>
            </div>
            <Link href={en ? GUIDE_EN : GUIDE_FR} className={`inline-flex min-h-12 shrink-0 items-center gap-2 self-start rounded-full border border-slate-300 bg-white px-6 font-semibold text-rg-encre transition-colors hover:border-rg-vert md:self-center ${FOCUS}`}>
                {en ? 'Read the Afro-descendant guide' : t('Lire le guide des Afro-descendants')} <Fleche />
            </Link>
        </div>
    )
    return nu ? bloc : <section className="mx-auto max-w-6xl px-5 py-6 md:px-8">{bloc}</section>
}
