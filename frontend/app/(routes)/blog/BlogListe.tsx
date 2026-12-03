'use client'

// Liste des articles. Les articles arrivent en props depuis page.tsx, lus côté
// serveur (03/12/2026) : ils sont dans le HTML, plus d'écran de chargement.

import { useState, useSyncExternalStore } from 'react'
import { motion } from 'framer-motion'
import Link from 'next/link'
import Image from 'next/image'
import { useTranslation } from '@/lib/translation'
import { typoFr } from '@/lib/titres-services'
import { Fleche, Loupe } from '@/components/ui/pictos'
import CarteArticle, { dateArticle, GRILLE_SOMMAIRE, CELLULE_SOMMAIRE } from '@/components/blog/CarteArticle'
import { RUBRIQUES, nomRubrique } from '@/components/blog/rubriques'

export interface BlogPost {
    id: string
    title: string
    slug: string
    excerpt: string
    cover_image: string
    category: string
    author: string
    views: number
    created_at: string
    tags: string[] | null
}

// Liste A « La une » (maquettes du 01/12/2026) : l'article le plus récent en
// une, les suivants en sommaire sur des colonnes séparées par des filets.

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
const CONTENANT = 'mx-auto w-full max-w-6xl px-5 md:px-8'
const EASE = [0.16, 1, 0.3, 1] as const
const POSTS_PER_PAGE = 9

// Lien « Sujets » d'un article : /blog?q=<sujet>. Lu après l'hydratation (le
// serveur rend la liste complète), sans effet ni écart d'hydratation.
const sansAbonnement = () => () => {}
const sujetUrl = () => new URLSearchParams(window.location.search).get('q') ?? ''

export default function BlogListe({ posts }: { posts: BlogPost[] }) {
    const { t: traduire } = useTranslation()
    const t = (x: string) => typoFr(traduire(x))
    const qUrl = useSyncExternalStore(sansAbonnement, sujetUrl, () => '')
    const [saisie, setSearch] = useState<string | null>(null)
    const search = saisie ?? qUrl
    const [category, setCategory] = useState('all')
    const [page, setPage] = useState(1)

    const s = search.trim().toLowerCase()
    const filtered = posts.filter(p => {
        const matchSearch = !s || [p.title, p.excerpt, ...(p.tags ?? [])].some(x => (x || '').toLowerCase().includes(s))
        const matchCat = category === 'all' || p.category === category
        return matchSearch && matchCat
    })

    const totalPages = Math.max(1, Math.ceil(filtered.length / POSTS_PER_PAGE))
    const paginated = filtered.slice((page - 1) * POSTS_PER_PAGE, page * POSTS_PER_PAGE)
    const une = page === 1 ? paginated[0] : undefined
    const reste = page === 1 ? paginated.slice(1) : paginated

    // Seules les rubriques qui ont des articles ; pas de filtre s'il n'y en a qu'une.
    const filtres = RUBRIQUES.filter(r => posts.some(p => p.category === r.cle))
    const avecFiltres = filtres.length >= 2
    const avecRecherche = posts.length >= 2 || search !== ''

    const choisirRubrique = (cle: string) => { setCategory(cle); setPage(1) }
    const reinitialiser = () => { setSearch(''); setCategory('all'); setPage(1) }
    const changerPage = (n: number) => { setPage(n); window.scrollTo({ top: 0 }) }

    return (
        <div className="bg-white pb-20 font-geist text-rg-encre">
            <header className={`${CONTENANT} grid gap-6 pb-6 pt-6 md:pt-10 lg:grid-cols-12 lg:items-end lg:gap-8`}>
                <div className="lg:col-span-7">
                    <h1 className="font-display text-5xl font-semibold leading-[0.98] tracking-[-0.03em] md:text-6xl lg:text-7xl">{t('Le blog')}</h1>
                    <p className="mt-4 max-w-[44ch] text-lg leading-relaxed text-rg-ardoise">{t('Guides, conseils et actualités pour réussir votre retour au Bénin.')}</p>
                </div>
                {avecRecherche && (
                    <label className="relative block lg:col-span-5 lg:w-full lg:max-w-md lg:justify-self-end">
                        <span className="sr-only">{t('Rechercher un article')}</span>
                        <Loupe className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-rg-ardoise" />
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
                            placeholder={t('Rechercher un article')}
                            className="h-12 w-full rounded-full border border-slate-300 bg-white pl-11 pr-4 text-base text-rg-encre placeholder:text-rg-ardoise focus-visible:border-rg-vert focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-rg-vert"
                        />
                    </label>
                )}
            </header>

            {avecFiltres && (
                <div className={CONTENANT}>
                    <div role="group" aria-label={t('Rubriques')} className="-mx-5 flex gap-1 overflow-x-auto border-y border-slate-200 px-5 py-3 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
                        {[{ cle: 'all', nom: 'Tous les articles' }, ...filtres].map(f => {
                            const actif = category === f.cle
                            return (
                                <button
                                    type="button"
                                    key={f.cle}
                                    aria-pressed={actif}
                                    onClick={() => choisirRubrique(f.cle)}
                                    className={`h-11 shrink-0 rounded-full border px-4 text-[15px] font-medium transition-colors ${FOCUS} ${actif ? 'border-rg-encre bg-rg-encre text-white' : 'border-transparent text-rg-ardoise hover:border-slate-300 hover:text-rg-encre'}`}
                                >
                                    {t(f.nom)}
                                </button>
                            )
                        })}
                    </div>
                </div>
            )}

            {filtered.length === 0 ? (
                <div className={`${CONTENANT} grid justify-items-start gap-4 py-16`}>
                    <p className="font-display text-3xl font-semibold tracking-[-0.02em]">{t('Aucun article trouvé')}</p>
                    {(search || category !== 'all') && (
                        <button type="button" onClick={reinitialiser} className={`inline-flex min-h-11 items-center rounded font-semibold text-rg-vert-fonce hover:underline ${FOCUS}`}>
                            {t('Réinitialiser les filtres')}
                        </button>
                    )}
                </div>
            ) : (
                <>
                    {une && (
                        <section aria-labelledby="une-titre" className={`${CONTENANT} grid gap-6 pt-6 md:pt-10 lg:grid-cols-12 lg:items-center lg:gap-8 lg:pt-14`}>
                            {une.cover_image && (
                                <Link href={`/blog/${une.slug}`} tabIndex={-1} aria-hidden className="relative -mx-5 block aspect-[16/9] overflow-hidden md:mx-0 md:rounded-2xl lg:col-span-7 lg:aspect-[4/3]">
                                    <motion.span className="absolute inset-0 block" initial={{ scale: 1.08 }} animate={{ scale: 1 }} transition={{ duration: 1.6, ease: EASE }}>
                                        <Image src={une.cover_image} alt="" fill sizes="(min-width: 1152px) 620px, (min-width: 1024px) 55vw, 100vw" fetchPriority="high" className="object-cover object-[center_30%]" />
                                    </motion.span>
                                    {/* Mouvement signature : le rideau forêt se lève sur la photo de une */}
                                    <motion.span aria-hidden className="absolute inset-0 block origin-top bg-rg-foret" initial={{ scaleY: 1 }} animate={{ scaleY: 0 }} transition={{ duration: 1.1, delay: 0.12, ease: EASE }} />
                                </Link>
                            )}
                            <div className={`grid content-start justify-items-start gap-5 ${une.cover_image ? 'lg:col-span-5' : 'lg:col-span-8'}`}>
                                <h2 id="une-titre" className="font-display text-[2rem] font-semibold leading-[1.08] tracking-[-0.02em] [text-wrap:balance] md:text-[2.5rem] lg:text-[2.75rem]">
                                    <Link href={`/blog/${une.slug}`} className={`rounded hover:underline hover:decoration-2 hover:underline-offset-[6px] ${FOCUS}`}>
                                        {t(une.title)}
                                    </Link>
                                </h2>
                                {(nomRubrique(une.category) || dateArticle(une.created_at)) && (
                                    <p className="flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-rg-ardoise">
                                        {nomRubrique(une.category) && <span className="font-semibold text-rg-vert-fonce">{t(nomRubrique(une.category))}</span>}
                                        {dateArticle(une.created_at) && <time dateTime={une.created_at}>{dateArticle(une.created_at)}</time>}
                                    </p>
                                )}
                                {une.excerpt && <p className="line-clamp-4 max-w-[52ch] text-lg leading-relaxed text-rg-ardoise md:line-clamp-none">{t(une.excerpt)}</p>}
                                <Link href={`/blog/${une.slug}`} className={`group inline-flex min-h-12 items-center gap-2 rounded-full bg-rg-vert px-6 font-semibold text-white transition-colors hover:bg-rg-vert-fonce active:bg-rg-foret ${FOCUS}`}>
                                    {t("Lire l'article")} <Fleche className="transition-transform group-hover:translate-x-[3px]" />
                                </Link>
                            </div>
                        </section>
                    )}

                    {reste.length > 0 && (
                        <section aria-labelledby="sommaire-titre" className={`${CONTENANT} ${une ? 'pt-16 lg:pt-24' : 'pt-8'}`}>
                            <h2 id="sommaire-titre" className="pb-4 font-display text-3xl font-semibold tracking-[-0.02em] md:text-4xl lg:border-b lg:border-slate-200">
                                {t(une ? 'Aussi au sommaire' : 'Articles')}
                            </h2>
                            <div className={GRILLE_SOMMAIRE}>
                                {reste.map(post => (
                                    <div key={post.id} className={CELLULE_SOMMAIRE}>
                                        <CarteArticle article={post} chapo />
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}

                    {totalPages > 1 && (
                        <nav aria-label={t('Pagination')} className={`${CONTENANT} mt-12 flex items-center justify-center gap-3`}>
                            <button
                                type="button"
                                onClick={() => changerPage(Math.max(1, page - 1))}
                                disabled={page === 1}
                                className={`inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-300 px-5 text-[15px] font-semibold transition-colors hover:border-rg-encre disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS}`}
                            >
                                <Fleche className="rotate-180" /> {t('Précédent')}
                            </button>
                            <span className="text-[15px] text-rg-ardoise">{page} / {totalPages}</span>
                            <button
                                type="button"
                                onClick={() => changerPage(Math.min(totalPages, page + 1))}
                                disabled={page === totalPages}
                                className={`inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-300 px-5 text-[15px] font-semibold transition-colors hover:border-rg-encre disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS}`}
                            >
                                {t('Suivant')} <Fleche />
                            </button>
                        </nav>
                    )}
                </>
            )}

            <section aria-labelledby="blog-action" className={`${CONTENANT} mt-16 lg:mt-24`}>
                    <div className="grid gap-6 rounded-3xl bg-rg-foret p-6 text-white sm:p-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                        <div>
                            <h2 id="blog-action" className="font-display text-3xl font-semibold leading-tight tracking-[-0.02em] md:text-4xl">{t("Prêt à passer à l'action ?")}</h2>
                            <p className="mt-3 max-w-[48ch] text-lg text-white/80">{t('Notre équipe vous accompagne dans chaque étape de votre projet.')}</p>
                        </div>
                        <div className="flex flex-wrap gap-3">
                            <Link href="/rendez-vous" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-rg-vert px-6 font-semibold text-white transition-colors hover:bg-rg-vert-fonce focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or">
                                {t('Prendre rendez-vous')} <Fleche />
                            </Link>
                            <Link href="/contact" className="inline-flex min-h-12 items-center rounded-full border border-white/40 px-6 font-semibold text-white transition-colors hover:border-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or">
                                {t('Nous contacter')}
                            </Link>
                        </div>
                    </div>
                </section>
        </div>
    )
}
