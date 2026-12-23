'use client'

// Carte produit de la boutique (maquette A « Le comptoir », 01/12/2026) :
// photo 4:5 entière, nom, ligne de description, prix, bouton toujours visible.

import Image from 'next/image'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { useCart } from '@/lib/store/cartStore'
import { useTranslation } from '@/lib/translation'
import { Plus, Sac } from '@/components/ui/pictos'
import { PrixPiece } from './Devise'
import { descriptionPiece, nomPiece, prixUnitaire } from './vitrine'

export interface Product {
    id: string
    title: string
    description: string
    long_description?: string
    price: number
    sale_price?: number | null
    currency: string
    images: string[]
    category: string
    stock: number
    is_active: boolean
    is_featured: boolean
}

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'

const TAILLES_BOUTON = {
    carte: 'min-h-11 px-3 text-base md:min-h-12 md:px-5',
    fiche: 'min-h-14 px-6 text-[17px]',
    barre: 'min-h-12 px-5 text-base',
}

/**
 * « Ajouter au panier », puis « Voir le panier » une fois la pièce dans le
 * panier : il ouvre le panier existant. Une pièce ne se retire que dans le
 * panier (bouton « Retirer »).
 */
export function BoutonPanier({ product, quantite = 1, taille = 'carte', className = '' }: {
    product: Product
    quantite?: number
    /** carte : contour, libellé court « Ajouter » sur téléphone ; fiche et barre : bouton plein. */
    taille?: keyof typeof TAILLES_BOUTON
    className?: string
}) {
    const { t } = useTranslation()
    const dansPanier = useCart(s => s.items.some(i => i.id === product.id))
    const addItem = useCart(s => s.addItem)
    const openCart = useCart(s => s.openCart)
    const nom = t(nomPiece(product.title))
    const plein = taille !== 'carte'
    const base = `inline-flex items-center justify-center gap-2 rounded-full border-[1.5px] font-semibold ${TAILLES_BOUTON[taille]} ${FOCUS}`

    if (product.stock <= 0) {
        return (
            <button type="button" disabled className={`${base} cursor-not-allowed border-slate-200 text-slate-600 ${className}`}>
                {t('Pièce vendue')}
            </button>
        )
    }

    const ajouter = () => addItem({
        id: product.id,
        title: product.title,
        price: product.price,
        sale_price: product.sale_price || undefined,
        currency: product.currency,
        image_url: product.images?.[0],
        max_stock: product.stock,
    }, quantite)

    const couleurs = dansPanier
        ? 'border-rg-foret bg-rg-foret text-white hover:bg-rg-encre'
        : plein
            ? 'border-rg-vert bg-rg-vert text-white hover:border-rg-vert-fonce hover:bg-rg-vert-fonce'
            : 'border-rg-vert bg-white text-rg-vert-fonce hover:bg-rg-vert hover:text-white'

    return (
        <button
            type="button"
            onClick={dansPanier ? openCart : ajouter}
            aria-label={dansPanier ? t('Voir le panier : {nom} y est', { nom }) : t('Ajouter au panier : {nom}', { nom })}
            className={`${base} overflow-hidden ${couleurs} ${className}`}
        >
            <AnimatePresence mode="wait" initial={false}>
                <motion.span
                    key={dansPanier ? 'voir' : 'ajouter'}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="inline-flex items-center gap-2 py-1 text-center leading-tight"
                >
                    {dansPanier ? (
                        // Carte sur téléphone : sans picto, « Voir le panier » tient dans une colonne de 173 px.
                        <><Sac className={taille === 'carte' ? 'hidden shrink-0 md:block' : 'shrink-0'} />{t('Voir le panier')}</>
                    ) : taille === 'carte' ? (
                        <><Plus className="shrink-0" /><span className="md:hidden">{t('Ajouter')}</span><span className="hidden md:inline">{t('Ajouter au panier')}</span></>
                    ) : (
                        <><Plus className="shrink-0" />{t('Ajouter au panier')}</>
                    )}
                </motion.span>
            </AnimatePresence>
        </button>
    )
}

export function ProductCard({ product, prioritaire = false }: { product: Product; prioritaire?: boolean }) {
    const { t } = useTranslation()
    const nom = t(nomPiece(product.title))
    const description = product.description ? t(descriptionPiece(product.description)) : ''
    const prix = prixUnitaire(product)
    const image = product.images?.[0]

    return (
        <article className="group relative flex h-full min-w-0 flex-col gap-3">
            <div className="relative aspect-[4/5] overflow-hidden rounded-xl border border-slate-200 bg-white md:rounded-2xl">
                {image ? (
                    <Image
                        src={image}
                        alt=""
                        fill
                        priority={prioritaire}
                        sizes="(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 50vw"
                        className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transition-none"
                    />
                ) : (
                    <div className="flex h-full items-center justify-center text-slate-400"><Sac taille={40} /></div>
                )}
                {product.stock <= 0 && (
                    <span className="absolute left-3 top-3 rounded-full bg-rg-encre px-3 py-1 text-base font-medium text-white">{t('Vendue')}</span>
                )}
            </div>
            <div className="flex flex-1 flex-col gap-1">
                <h3 className="font-display text-lg font-semibold leading-tight tracking-[-0.015em] text-rg-encre md:text-[21px]">
                    <Link
                        href={`/boutique/${product.id}`}
                        className="outline-none decoration-[1.5px] underline-offset-[0.18em] after:absolute after:inset-0 after:rounded-2xl hover:text-rg-vert-fonce hover:underline focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-rg-vert"
                    >
                        {nom}
                    </Link>
                </h3>
                {description && <p className="line-clamp-2 text-base leading-snug text-rg-ardoise">{description}</p>}
                <PrixPiece
                    montant={prix}
                    prixBarre={prix < product.price ? product.price : undefined}
                    devise={product.currency}
                    className="mt-auto pt-2"
                />
                <BoutonPanier product={product} className="relative z-10 mt-3 w-full" />
            </div>
        </article>
    )
}
