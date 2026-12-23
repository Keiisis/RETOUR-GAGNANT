'use client'

// Catalogue de la boutique : maquette A « Le comptoir » (choisie par Kevin le
// 01/12/2026), avec la ligne de description et la barre du panier de la C.

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from '@/lib/translation'
import { useCart } from '@/lib/store/cartStore'
import { Chevron, Loupe } from '@/components/ui/pictos'
import { ProductCard, type Product } from '@/components/boutique/ProductCard'
import { ChoixDevise } from '@/components/boutique/Devise'
import { LignesLivraison } from '@/components/boutique/Livraison'
import { MiniPanier } from '@/components/boutique/MiniPanier'
import { compterCategories, filtrerPieces, type Tri } from '@/components/boutique/vitrine'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
const GRILLE = 'grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-3 md:gap-x-5 md:gap-y-10 xl:grid-cols-4 xl:gap-x-6 xl:gap-y-12'

function Puce({ actif, onClick, libelle, nombre }: { actif: boolean; onClick: () => void; libelle: string; nombre: number }) {
    return (
        <button
            type="button"
            aria-pressed={actif}
            onClick={onClick}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-base font-medium ${FOCUS} ${actif ? 'border-rg-encre bg-rg-encre text-white' : 'border-slate-200 bg-white text-rg-encre hover:border-slate-400'}`}
        >
            {libelle}
            <span className={`tabular-nums ${actif ? 'text-white/75' : 'text-slate-500'}`}>{nombre}</span>
        </button>
    )
}

export default function BoutiquePage() {
    const { t } = useTranslation()
    const itemCount = useCart(s => s.itemCount)
    const [products, setProducts] = useState<Product[]>([])
    const [loading, setLoading] = useState(true)
    const [recherche, setRecherche] = useState('')
    const [categorie, setCategorie] = useState<string | null>(null)
    const [tri, setTri] = useState<Tri>('recent')

    useEffect(() => {
        const fetchProducts = async () => {
            try {
                const res = await fetch('/api/products')
                const data = await res.json()
                if (data.products) setProducts(data.products)
            } catch (err) {
                console.error('Failed to load products:', err)
            } finally {
                setLoading(false)
            }
        }
        fetchProducts()
    }, [])

    const actives = useMemo(() => products.filter(p => p.is_active), [products])
    const categories = useMemo(() => compterCategories(actives), [actives])
    const visibles = useMemo(() => filtrerPieces(actives, { categorie, recherche, tri }), [actives, categorie, recherche, tri])

    const n = actives.length
    const uniques = n > 0 && actives.every(p => p.stock <= 1)
    const chapo = n === 0 ? '' : n > 1
        ? (uniques ? t('{n} pièces, chacune en un seul exemplaire.', { n }) : t('{n} pièces en vente.', { n }))
        : (uniques ? t('1 pièce, en un seul exemplaire.') : t('1 pièce en vente.'))
    const compte = visibles.length > 1 ? t('{n} pièces', { n: visibles.length }) : t('{n} pièce', { n: visibles.length })
    const toutAfficher = () => { setRecherche(''); setCategorie(null) }

    return (
        <div className={`bg-white font-geist text-rg-encre ${itemCount > 0 ? 'pb-28 md:pb-12' : ''}`}>
            <section className="container mx-auto px-4 pb-5 pt-2">
                <div className="flex items-end justify-between gap-8">
                    <div>
                        <h1 className="font-display text-[36px] font-semibold leading-[1.05] tracking-[-0.025em] md:text-[44px] xl:text-[48px]">
                            {t('Boutique')}
                        </h1>
                        {chapo && <p className="mt-2 max-w-[46ch] text-base text-rg-ardoise md:text-lg">{chapo}</p>}
                    </div>
                    <div className="hidden md:block"><ChoixDevise /></div>
                </div>
            </section>

            {/* Barre de recherche et de filtres : collante à partir de la tablette */}
            <div className="border-y border-slate-200 bg-white md:sticky md:top-20 md:z-30">
                <div className="container mx-auto flex flex-wrap items-center gap-3 px-4 py-3 xl:min-h-[72px] xl:flex-nowrap xl:gap-4">
                    <label className="relative flex w-full items-center xl:w-auto xl:flex-[0_1_380px]">
                        <span className="sr-only">{t('Rechercher une pièce')}</span>
                        <Loupe taille={20} className="pointer-events-none absolute left-4 text-slate-500" />
                        <input
                            type="search"
                            value={recherche}
                            onChange={e => setRecherche(e.target.value)}
                            placeholder={t('Rechercher une pièce')}
                            autoComplete="off"
                            className="min-h-12 w-full rounded-full border-[1.5px] border-slate-400 bg-white pl-12 pr-4 text-base text-rg-encre placeholder:text-slate-500 hover:border-rg-encre focus-visible:border-rg-vert focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-rg-vert"
                        />
                    </label>

                    {/* Un seul rang de puces ; il n'apparaît que si la boutique a au moins deux catégories */}
                    {categories.length > 1 && (
                        <div
                            role="group"
                            aria-label={t('Catégorie')}
                            className="-mx-4 -my-1 flex min-w-0 flex-[1_1_100%] gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:flex-1 md:px-1"
                        >
                            <Puce actif={categorie === null} onClick={() => setCategorie(null)} libelle={t('Toutes')} nombre={n} />
                            {categories.map(c => (
                                <Puce
                                    key={c.categorie}
                                    actif={categorie === c.categorie}
                                    onClick={() => setCategorie(c.categorie)}
                                    libelle={t(c.categorie)}
                                    nombre={c.nombre}
                                />
                            ))}
                        </div>
                    )}

                    <div className="flex w-full items-center gap-3 md:ml-auto md:w-auto">
                        <p aria-live="polite" className="sr-only md:not-sr-only md:whitespace-nowrap md:text-base md:text-slate-600">
                            {loading ? '' : compte}
                        </p>
                        <label className="relative inline-flex items-center gap-2 text-slate-600">
                            <span className="sr-only md:not-sr-only md:whitespace-nowrap md:text-base">{t('Trier par')}</span>
                            <select
                                value={tri}
                                onChange={e => setTri(e.target.value as Tri)}
                                className="min-h-11 cursor-pointer appearance-none rounded-full border-[1.5px] border-slate-400 bg-white pl-4 pr-10 text-base font-medium text-rg-encre focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-rg-vert"
                            >
                                <option value="recent">{t('Nouveautés')}</option>
                                <option value="prix-croissant">{t('Prix croissant')}</option>
                                <option value="prix-decroissant">{t('Prix décroissant')}</option>
                            </select>
                            <Chevron className="pointer-events-none absolute right-3 text-rg-encre" />
                        </label>
                        <div className="ml-auto md:hidden"><ChoixDevise /></div>
                    </div>
                </div>
            </div>

            <section aria-label={t('Pièces en vente')} className="container mx-auto px-4 pb-16 pt-6 md:pb-24 md:pt-8">
                {loading ? (
                    <>
                        <p role="status" className="sr-only">{t('Chargement des pièces')}</p>
                        <ul aria-hidden className={`${GRILLE} motion-safe:animate-pulse`}>
                            {Array.from({ length: 8 }).map((_, i) => (
                                <li key={i} className="flex flex-col gap-3">
                                    <div className="aspect-[4/5] rounded-xl border border-slate-200 md:rounded-2xl" />
                                    <div className="h-5 w-3/4 rounded-full bg-slate-200" />
                                    <div className="h-4 w-1/2 rounded-full bg-slate-200" />
                                    <div className="mt-2 h-11 rounded-full border border-slate-200 md:h-12" />
                                </li>
                            ))}
                        </ul>
                    </>
                ) : visibles.length > 0 ? (
                    <ul className={GRILLE}>
                        {visibles.map((p, i) => (
                            <li key={p.id} className="min-w-0">
                                <ProductCard product={p} prioritaire={i < 4} />
                            </li>
                        ))}
                    </ul>
                ) : n > 0 ? (
                    <p className="py-16 text-lg">
                        {t('Aucune pièce ne correspond à votre recherche.')}{' '}
                        <button type="button" onClick={toutAfficher} className={`min-h-11 font-semibold text-rg-vert-fonce underline underline-offset-4 ${FOCUS}`}>
                            {t('Tout afficher')}
                        </button>
                    </p>
                ) : (
                    <p className="py-16 text-lg text-rg-ardoise">{t('Aucune pièce en vente pour le moment.')}</p>
                )}
            </section>

            {n > 0 && (
                <section aria-labelledby="t-livraison" className="container mx-auto px-4 pb-16 md:pb-24">
                    <div className="grid gap-8 rounded-3xl border border-slate-200 p-6 md:p-10 xl:grid-cols-[4fr_8fr]">
                        <div>
                            <h2 id="t-livraison" className="font-display text-2xl font-semibold leading-tight tracking-[-0.02em] md:text-[30px]">
                                {t('Livraison depuis le Bénin')}
                            </h2>
                            <p className="mt-3 text-base text-rg-ardoise">{t('Frais ajoutés au paiement selon le pays de livraison.')}</p>
                        </div>
                        <dl className="grid grid-cols-2 gap-6 md:grid-cols-4">
                            <LignesLivraison
                                classeLigne="flex flex-col gap-1 border-t-[1.5px] border-rg-encre pt-4"
                                classeTerme="text-base text-rg-ardoise"
                                classeValeur="text-xl font-semibold"
                            />
                        </dl>
                    </div>
                </section>
            )}

            <MiniPanier />
        </div>
    )
}
