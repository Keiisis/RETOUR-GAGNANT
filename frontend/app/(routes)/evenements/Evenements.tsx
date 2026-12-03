'use client'

import { useState, type MouseEvent } from 'react'
import { motion } from 'framer-motion'
import Link from 'next/link'
import Image from 'next/image'
import { useTranslation } from '@/lib/translation'
import { typoFr } from '@/lib/titres-services'
import { Fleche, Loupe } from '@/components/ui/pictos'
import CarteEvenement from '@/components/evenements/CarteEvenement'
import { type Evenement, CATEGORIES_EVT, nomCategorie, dateLongue, dateCourte, heure, prixFcfa } from '@/components/evenements/evenement'

// Liste A « L'affiche » (maquettes du 01/12/2026) : le prochain événement en
// affiche, les suivants en cartes, état vide soigné, « Déjà vécu » si la base
// contient des événements terminés.

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
const CONTENANT = 'mx-auto w-full max-w-6xl px-5 md:px-8'
const EASE = [0.16, 1, 0.3, 1] as const
const BOUTON_PLEIN = 'inline-flex min-h-12 items-center gap-2 rounded-full bg-rg-vert px-6 font-semibold text-white transition-colors hover:bg-rg-vert-fonce active:bg-rg-foret'
const BOUTON_TRAIT = `inline-flex min-h-12 items-center gap-2 rounded-full border border-slate-300 bg-white px-6 font-semibold text-rg-encre transition-colors hover:border-rg-encre ${FOCUS}`

// Lien vers la lettre d'information du pied de page (champ #nl-email).
function allerLettre(e: MouseEvent<HTMLAnchorElement>) {
    const champ = document.getElementById('nl-email')
    if (!champ) return
    e.preventDefault()
    const reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    champ.scrollIntoView({ behavior: reduit ? 'auto' : 'smooth', block: 'center' })
    champ.focus({ preventScroll: true })
}

// Événements à venir et passés, lus et triés côté serveur par page.tsx (03/12/2026).
export default function Evenements({ aVenir, passes }: { aVenir: Evenement[]; passes: Evenement[] }) {
    const { t: traduire } = useTranslation()
    const t = (x: string) => typoFr(traduire(x))
    const [activeCategory, setActiveCategory] = useState('all')
    const [search, setSearch] = useState('')

    const filtered = aVenir.filter(e => {
        if (activeCategory !== 'all' && e.category !== activeCategory) return false
        if (search && !e.title.toLowerCase().includes(search.toLowerCase())) return false
        return true
    })
    // En affiche : l'événement mis en avant dans l'admin, sinon le prochain.
    const affiche = filtered.find(e => e.is_featured) ?? filtered[0]
    const suivants = filtered.filter(e => e !== affiche)

    // Recherche et filtres seulement quand ils servent à quelque chose.
    const categories = CATEGORIES_EVT.filter(c => aVenir.some(e => e.category === c.value))
    const avecFiltres = categories.length >= 2
    const avecRecherche = aVenir.length >= 2 || search !== ''

    const horaires = (e: Evenement) => [heure(e.start_date), heure(e.end_date)].filter(Boolean).join(' – ')
    const prixAffiche = (e: Evenement) => e.price_standard > 0
        ? (e.price_vip > e.price_standard ? `${t('À partir de')} ${prixFcfa(e.price_standard)}` : prixFcfa(e.price_standard))
        : t('Gratuit')

    return (
        <div className="bg-white pb-20 font-geist text-rg-encre">
            <header className={`${CONTENANT} grid gap-6 pb-6 pt-6 md:pt-10 lg:grid-cols-12 lg:items-end lg:gap-8`}>
                <div className="lg:col-span-7">
                    <h1 className="font-display text-[2.75rem] font-semibold leading-[0.98] tracking-[-0.03em] md:text-6xl lg:text-7xl">{t('Nos événements')}</h1>
                    <p className="mt-4 max-w-[46ch] text-lg leading-relaxed text-rg-ardoise">{t('Galas, conférences et salons : rencontres B2B et opportunités d’affaires.')}</p>
                </div>
                {(avecRecherche || avecFiltres) && (
                    <div className="grid gap-3 lg:col-span-5">
                        {avecRecherche && (
                            <label className="relative block">
                                <span className="sr-only">{t('Rechercher un événement')}</span>
                                <Loupe className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-rg-ardoise" />
                                <input
                                    type="search"
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                    placeholder={t('Rechercher un événement')}
                                    className="h-12 w-full rounded-full border border-slate-300 bg-white pl-11 pr-4 text-base text-rg-encre placeholder:text-rg-ardoise focus-visible:border-rg-vert focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-rg-vert"
                                />
                            </label>
                        )}
                        {avecFiltres && (
                            <div role="group" aria-label={t('Catégories')} className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
                                {[{ value: 'all', label: 'Tous' }, ...categories].map(cat => {
                                    const actif = activeCategory === cat.value
                                    return (
                                        <button
                                            type="button"
                                            key={cat.value}
                                            aria-pressed={actif}
                                            onClick={() => setActiveCategory(cat.value)}
                                            className={`h-11 shrink-0 rounded-full border px-4 text-[15px] font-medium transition-colors ${FOCUS} ${actif ? 'border-rg-encre bg-rg-encre text-white' : 'border-slate-200 bg-white text-rg-ardoise hover:border-rg-encre hover:text-rg-encre'}`}
                                        >
                                            {t(cat.label)}
                                        </button>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                )}
            </header>

            {aVenir.length === 0 ? (
                /* État vide : aujourd'hui l'API ne renvoie aucun événement à venir */
                <section aria-labelledby="vide-titre" className={`${CONTENANT} grid items-center gap-8 pt-6 md:pt-10 lg:grid-cols-12`}>
                    <div className="grid justify-items-start gap-5 lg:col-span-6">
                        <h2 id="vide-titre" className="font-display text-[2rem] font-semibold leading-[1.08] tracking-[-0.02em] [text-wrap:balance] md:text-5xl">
                            {t('Aucun événement à l’affiche pour l’instant')}
                        </h2>
                        <p className="max-w-[44ch] text-lg leading-relaxed text-rg-ardoise">
                            {t('Les prochains galas, conférences et salons seront annoncés ici et dans la lettre d’information.')}
                        </p>
                        <div className="flex flex-wrap gap-3">
                            <a href="#nl-email" onClick={allerLettre} className={`${BOUTON_PLEIN} ${FOCUS}`}>
                                {t('Recevoir la lettre d’information')} <Fleche />
                            </a>
                            <Link href="/contact" className={BOUTON_TRAIT}>{t('Nous contacter')}</Link>
                        </div>
                    </div>
                    <div className="relative -mx-5 aspect-[4/3] overflow-hidden md:mx-0 md:rounded-3xl lg:col-span-6">
                        <Image src="/images/depliant/porte-non-retour.jpg" alt="" fill sizes="(min-width: 1152px) 540px, (min-width: 1024px) 45vw, 100vw" className="object-cover" />
                    </div>
                </section>
            ) : filtered.length === 0 ? (
                <div className={`${CONTENANT} grid justify-items-start gap-4 py-16`}>
                    <p className="font-display text-3xl font-semibold tracking-[-0.02em]">{t('Aucun événement trouvé')}</p>
                    <button type="button" onClick={() => { setSearch(''); setActiveCategory('all') }} className={`inline-flex min-h-11 items-center rounded font-semibold text-rg-vert-fonce hover:underline ${FOCUS}`}>
                        {t('Réinitialiser les filtres')}
                    </button>
                </div>
            ) : (
                <>
                    {affiche && (
                        <div className="mx-auto w-full max-w-6xl md:px-8">
                            <article aria-labelledby="affiche-titre" className="relative isolate grid min-h-[420px] items-end overflow-hidden bg-rg-foret text-white md:min-h-[520px] md:items-center md:rounded-3xl">
                                {affiche.cover_image_url && (
                                    <motion.div className="absolute inset-0 -z-20" initial={{ scale: 1.06 }} animate={{ scale: 1 }} transition={{ duration: 1.6, ease: EASE }}>
                                        <Image src={affiche.cover_image_url} alt="" fill sizes="(min-width: 1152px) 1088px, 100vw" fetchPriority="high" className="object-cover object-[60%_40%]" />
                                    </motion.div>
                                )}
                                {/* Voile forêt uni (pas de dégradé) */}
                                <div aria-hidden className="absolute inset-0 -z-10 bg-rg-foret/75" />
                                <motion.div
                                    className="grid max-w-[680px] justify-items-start gap-5 p-6 sm:p-10 lg:p-14"
                                    initial={{ opacity: 0, y: 32 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.9, ease: EASE }}
                                >
                                    <h2 id="affiche-titre" className="font-display text-[2.25rem] font-semibold leading-[1.02] tracking-[-0.025em] [text-wrap:balance] md:text-5xl lg:text-6xl">
                                        {t(affiche.title)}
                                    </h2>
                                    <div className="grid gap-1">
                                        {dateLongue(affiche.start_date) && (
                                            <p className="font-display text-2xl font-semibold leading-tight text-rg-or md:text-3xl">{dateLongue(affiche.start_date)}</p>
                                        )}
                                        <p className="flex flex-wrap gap-x-4 gap-y-1 text-base text-white/85">
                                            {nomCategorie(affiche.category) && <span className="font-semibold text-white">{t(nomCategorie(affiche.category))}</span>}
                                            {horaires(affiche) && <span>{horaires(affiche)}</span>}
                                            {affiche.location && <span>{t(affiche.location)}</span>}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                                        <Link href={`/evenements/${affiche.slug}`} className={`group ${BOUTON_PLEIN} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or`}>
                                            {t('Réserver')} <Fleche className="transition-transform group-hover:translate-x-[3px]" />
                                        </Link>
                                        <p className="text-lg text-white/85">{prixAffiche(affiche)}</p>
                                    </div>
                                </motion.div>
                            </article>
                        </div>
                    )}

                    {suivants.length > 0 && (
                        <section aria-labelledby="ensuite-titre" className={`${CONTENANT} pt-16 lg:pt-24`}>
                            <h2 id="ensuite-titre" className="border-b border-slate-200 pb-4 font-display text-3xl font-semibold tracking-[-0.02em] md:text-4xl">{t('Ensuite à l’affiche')}</h2>
                            <div className="grid gap-x-8 gap-y-12 pt-8 sm:grid-cols-2 lg:grid-cols-3">
                                {suivants.map(evt => <CarteEvenement key={evt.id} evt={evt} />)}
                            </div>
                        </section>
                    )}
                </>
            )}

            {passes.length > 0 && (
                <section aria-labelledby="vecu-titre" className={`${CONTENANT} pt-16 lg:pt-24`}>
                    <h2 id="vecu-titre" className="pb-4 font-display text-3xl font-semibold tracking-[-0.02em] md:text-4xl">{t('Déjà vécu')}</h2>
                    <ul className="border-t border-slate-200">
                        {passes.map(evt => (
                            <li key={evt.id} className="border-b border-slate-200">
                                <Link href={`/evenements/${evt.slug}`} className={`group grid min-h-16 gap-1 rounded py-4 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:items-center sm:gap-6 ${FOCUS}`}>
                                    <span className="text-[15px] text-rg-ardoise">{dateCourte(evt.start_date)}</span>
                                    <span className="font-display text-xl font-semibold leading-snug group-hover:underline">{t(evt.title)}</span>
                                    {evt.location && <span className="text-[15px] text-rg-ardoise">{t(evt.location)}</span>}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <section aria-labelledby="orga-titre" className={`${CONTENANT} mt-16 lg:mt-24`}>
                    <div className="flex flex-wrap items-center justify-between gap-6 border-t border-slate-200 pt-10">
                        <div>
                            <h2 id="orga-titre" className="font-display text-3xl font-semibold tracking-[-0.02em]">{t('Vous organisez un événement ?')}</h2>
                            <p className="mt-2 text-lg text-rg-ardoise">{t('Rejoignez le réseau RGB et touchez la diaspora béninoise.')}</p>
                        </div>
                        <Link href="/devenir-partenaire" className={BOUTON_TRAIT}>
                            {t('Devenir partenaire')} <Fleche />
                        </Link>
                    </div>
                </section>
        </div>
    )
}
