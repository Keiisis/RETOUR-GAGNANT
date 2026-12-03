'use client'

// Guide « Nationalité béninoise des Afro-descendants » (FR /nationalite/afro-descendants,
// EN /en/benin-citizenship-afro-descendants). Même langage que /nationalite
// (maquette B « Le dossier », 01/12/2026) : Fraunces + Geist, listes à filets,
// numéros en Fraunces vert, aplat forêt, FAQ en <details> (réponses dans le HTML).
// Le texte arrive en props depuis page.tsx (rendu serveur, lib/content/guideAfro.ts).

import Image from 'next/image'
import Link from 'next/link'
import { useTranslation } from '@/lib/translation'
import { typoFr } from '@/lib/titres-services'
import { Chevron, Coche, Fleche } from '@/components/ui/pictos'
import type { GuideAfroContent } from '@/lib/content/guideAfro'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
const BOUTON = `inline-flex h-[52px] items-center justify-center gap-3 rounded-full bg-rg-vert px-6 text-[17px] font-semibold text-white transition-colors hover:bg-rg-vert-fonce active:bg-rg-foret ${FOCUS}`
const LIEN = `inline-flex min-h-11 items-center font-semibold text-rg-vert-fonce underline decoration-1 underline-offset-[0.2em] hover:text-rg-foret ${FOCUS}`
const CADRE = 'mx-auto w-full max-w-[1440px] px-5 md:px-10 xl:px-16'
const H2 = 'font-display text-[28px] font-semibold leading-[1.1] tracking-[-0.02em] [text-wrap:balance] lg:text-[36px]'

export default function GuideAfro({ c, en = false }: { c: GuideAfroContent; en?: boolean }) {
    const { t: traduire } = useTranslation()
    // Version anglaise : texte déjà en anglais, sans typographie française.
    const t = (x: string) => (en ? x : typoFr(traduire(x)))
    const date = new Date(`${c.maj}T00:00:00Z`)
    const majAffichee = Number.isNaN(date.getTime()) ? c.maj : new Intl.DateTimeFormat(en ? 'en-US' : 'fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(date)
    const ancres = [
        ...c.sections.map(s => ({ id: s.id, titre: s.titre })),
        { id: 'faq', titre: c.faq_titre },
        { id: 'sources', titre: c.sources_titre },
        { id: 'retour-gagnant', titre: c.rgb_titre },
    ]

    return (
        <div className="bg-white font-geist text-rg-encre">
            {/* ═══ EN-TÊTE : réponse en premier, photo d'archive ═══ */}
            <header className={`${CADRE} grid items-center gap-10 pb-14 pt-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16 lg:pb-20 lg:pt-16`}>
                <div>
                    <h1 className="max-w-[20ch] font-display text-[36px] font-semibold leading-[1.05] tracking-[-0.02em] [text-wrap:balance] md:text-5xl xl:text-[56px]">
                        {t(c.titre)}
                    </h1>
                    <p className="mt-6 max-w-[42rem] text-[17px] leading-relaxed text-rg-ardoise md:text-[19px]">{t(c.chapo)}</p>
                    <p className="mt-4 text-base text-rg-ardoise">
                        {t(c.libelle_maj)} <time dateTime={c.maj} className="font-semibold text-rg-encre">{majAffichee}</time>
                    </p>
                </div>
                <figure className="relative -mx-5 aspect-[3/2] overflow-hidden sm:mx-0 sm:rounded-3xl">
                    {/* Copie 1280 px (105 Ko) : l'optimiseur local renvoyait l'original de 4079 px (859 Ko). */}
                    <Image src="/images/depliant/registre-historique-1280.webp" alt={t(c.photo_alt)} fill priority sizes="(min-width: 1440px) 540px, (min-width: 1024px) 38vw, 100vw" className="object-cover" />
                </figure>
            </header>

            {/* ═══ L'ESSENTIEL : faits clés ═══ */}
            <div className={CADRE}>
                <dl className="grid border-t border-slate-200 sm:grid-cols-2 sm:border-t-0 lg:grid-cols-5">
                    {c.faits.map(f => (
                        <div key={f.libelle} className="border-b border-slate-200 py-3 sm:border-b-0 sm:border-t sm:pr-6">
                            <dt className="text-base text-rg-ardoise">{t(f.libelle)}</dt>
                            <dd className="mt-1 font-display text-xl font-semibold">{t(f.valeur)}</dd>
                        </div>
                    ))}
                </dl>
            </div>

            {/* ═══ CORPS : sommaire à gauche, sections à droite ═══ */}
            <div className={`${CADRE} grid gap-10 pt-16 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16 lg:pt-24`}>
                <nav aria-labelledby="t-sommaire" className="lg:sticky lg:top-28 lg:self-start">
                    <h2 id="t-sommaire" className="text-base font-semibold text-rg-ardoise">{t(c.sommaire)}</h2>
                    <ol className="mt-3">
                        {ancres.map((a, i) => (
                            <li key={a.id} className="border-t border-slate-200">
                                <a href={`#${a.id}`} className={`grid min-h-11 grid-cols-[32px_minmax(0,1fr)] items-baseline py-2 text-[15px] leading-snug hover:text-rg-vert-fonce ${FOCUS}`}>
                                    <span className="tabular-nums text-rg-ardoise" aria-hidden>{i + 1}</span>
                                    <span>{t(a.titre)}</span>
                                </a>
                            </li>
                        ))}
                    </ol>
                </nav>

                <article className="min-w-0">
                    {c.sections.map(s => (
                        <section key={s.id} id={s.id} aria-labelledby={`t-${s.id}`} className="scroll-mt-28 border-t border-slate-200 pb-12 pt-8 first:border-t-0 first:pt-0">
                            <h2 id={`t-${s.id}`} className={H2}>{t(s.titre)}</h2>
                            {s.texte && <p className="mt-4 max-w-[44rem] text-lg leading-relaxed text-rg-ardoise">{t(s.texte)}</p>}
                            {s.points.length > 0 && (s.numerote ? (
                                <ol className="mt-5 max-w-[44rem]">
                                    {s.points.map((p, i) => (
                                        <li key={i} className="grid grid-cols-[48px_minmax(0,1fr)] border-t border-slate-200 py-4 text-lg">
                                            <span className="font-display text-[28px] font-semibold leading-[1.1] text-rg-vert-fonce tabular-nums" aria-hidden>{i + 1}</span>
                                            <span>{t(p)}</span>
                                        </li>
                                    ))}
                                </ol>
                            ) : (
                                <ul className="mt-5 max-w-[44rem]">
                                    {s.points.map((p, i) => (
                                        <li key={i} className="flex gap-3 border-t border-slate-200 py-4 text-lg">
                                            <Coche className="mt-1 shrink-0 text-rg-vert-fonce" /> <span>{t(p)}</span>
                                        </li>
                                    ))}
                                </ul>
                            ))}
                        </section>
                    ))}

                    {/* ═══ FAQ : <details>, réponses présentes dans le HTML ═══ */}
                    <section id="faq" aria-labelledby="t-faq" className="scroll-mt-28 border-t border-slate-200 pb-12 pt-8">
                        <h2 id="t-faq" className={H2}>{t(c.faq_titre)}</h2>
                        <div className="mt-6">
                            {c.faq.map((f, i) => (
                                <details key={i} className="group border-b border-slate-200 first:border-t">
                                    <summary className={`flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-left [&::-webkit-details-marker]:hidden ${FOCUS}`}>
                                        <h3 className="text-[17px] font-semibold leading-snug transition-colors group-hover:text-rg-vert-fonce">{t(f.q)}</h3>
                                        <Chevron className="shrink-0 text-rg-ardoise transition-transform duration-300 group-open:rotate-180 motion-reduce:transition-none" />
                                    </summary>
                                    <p className="whitespace-pre-line pb-6 text-base leading-relaxed text-rg-ardoise duration-300 animate-in fade-in-0 slide-in-from-top-1 motion-reduce:animate-none lg:pr-16">{t(f.r)}</p>
                                </details>
                            ))}
                        </div>
                    </section>

                    {/* ═══ SOURCES OFFICIELLES ═══ */}
                    <section id="sources" aria-labelledby="t-sources" className="scroll-mt-28 border-t border-slate-200 pt-8">
                        <h2 id="t-sources" className={H2}>{t(c.sources_titre)}</h2>
                        <ul className="mt-5">
                            {c.sources.map(s => (
                                <li key={s.url} className="border-t border-slate-200 py-3 first:border-t-0">
                                    <a href={s.url} target="_blank" rel="noopener noreferrer" className={LIEN}>{t(s.libelle)}</a>
                                </li>
                            ))}
                        </ul>
                    </section>
                </article>
            </div>

            {/* ═══ CE QUE RETOUR GAGNANT FAIT : aplat forêt ═══ */}
            <section id="retour-gagnant" aria-labelledby="t-rgb" className="mt-20 scroll-mt-20 bg-rg-foret text-white lg:mt-32">
                <div className={`${CADRE} grid gap-10 py-16 lg:grid-cols-2 lg:gap-16 lg:py-24`}>
                    <div>
                        <h2 id="t-rgb" className="max-w-[18ch] font-display text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] [text-wrap:balance] lg:text-5xl">{t(c.rgb_titre)}</h2>
                        <p className="mt-4 max-w-[36rem] text-lg text-white/80">{t(c.rgb_texte)}</p>
                        <div className="mt-8 flex flex-col items-start gap-2">
                            <Link href="/nationalite/formulaire" className={`${BOUTON} w-full sm:w-auto focus-visible:outline-rg-or`}>
                                {t(c.cta_formulaire)} <Fleche />
                            </Link>
                            <Link href="/rendez-vous?sujet=nationalite" className="inline-flex min-h-11 items-center font-semibold text-white underline decoration-1 underline-offset-[0.2em] hover:text-rg-or focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or">
                                {t(c.cta_rdv)}
                            </Link>
                            <Link href={en ? '/en/benin-passport' : '/services/passeport'} className="inline-flex min-h-11 items-center text-white/80 underline decoration-1 underline-offset-[0.2em] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or">
                                {t(c.lien_passeport)}
                            </Link>
                        </div>
                    </div>
                    <ol className="self-center">
                        {c.rgb_points.map((p, i) => (
                            <li key={i} className="grid grid-cols-[48px_minmax(0,1fr)] border-t border-white/20 py-4 text-lg">
                                <span className="font-display text-[28px] font-semibold leading-[1.1] text-rg-or tabular-nums" aria-hidden>{i + 1}</span>
                                <span>{t(p)}</span>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>
        </div>
    )
}
