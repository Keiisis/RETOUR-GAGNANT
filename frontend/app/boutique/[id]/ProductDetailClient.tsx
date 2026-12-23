'use client'

// Fiche d'une pièce : maquette A (choisie par Kevin le 01/12/2026). Vignettes,
// encadré d'achat collant, devise à côté du prix, livraison et paiement visibles.

import { useEffect, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from '@/lib/translation'
import { Coche, Fleche, Moins, Plus, Rotation, Sac } from '@/components/ui/pictos'
import { BoutonPanier, ProductCard, type Product } from '@/components/boutique/ProductCard'
import { PaymentModal } from '@/components/boutique/PaymentModal'
import { ProductReviews } from '@/components/boutique/ProductReviews'
import { ChoixDevise, PrixPiece, usePrixBoutique } from '@/components/boutique/Devise'
import { LignesLivraison } from '@/components/boutique/Livraison'
import { descriptionPiece, listeOu, moyensPaiement, nomPiece, prixUnitaire } from '@/components/boutique/vitrine'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
const LIGNE = 'grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 border-t border-slate-200 py-3'
const EASE = [0.16, 1, 0.3, 1] as const

export default function ProductDetailPage() {
    const params = useParams()
    const productId = params.id as string
    const { t } = useTranslation()
    const { prix: formater } = usePrixBoutique()

    const [product, setProduct] = useState<Product | null>(null)
    const [loading, setLoading] = useState(true)
    const [currentImage, setCurrentImage] = useState(0)
    const [quantity, setQuantity] = useState(1)
    const [isPaymentOpen, setIsPaymentOpen] = useState(false)
    const [moyens, setMoyens] = useState<string[]>([])
    // Barre d'achat du téléphone : visible quand le prix de l'encadré ne l'est pas,
    // et jamais par-dessus les pièces suggérées (elle s'efface quand on les atteint).
    const [prixVisible, setPrixVisible] = useState(true)
    const [finAtteinte, setFinAtteinte] = useState(false)
    const prixRef = useRef<HTMLDivElement>(null)
    const finRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        if (!productId) return
        fetch(`/api/products/${productId}`)
            .then(res => res.json())
            .then(data => {
                if (data.product) setProduct(data.product)
            })
            .catch(err => console.error('Failed to load product:', err))
            .finally(() => setLoading(false))
    }, [productId])

    useEffect(() => {
        fetch('/api/settings/payment')
            .then(r => r.json())
            .then(d => setMoyens(moyensPaiement(d || {})))
            .catch(() => setMoyens([]))
    }, [])

    useEffect(() => {
        const prix = prixRef.current
        const fin = finRef.current
        if (!prix || !fin) return
        // La barre occupe le bas de l'écran : un prix caché derrière elle ne compte pas comme vu.
        const surPrix = new IntersectionObserver(([e]) => setPrixVisible(e.isIntersecting), { rootMargin: '0px 0px -176px 0px' })
        const surFin = new IntersectionObserver(([e]) => setFinAtteinte(e.isIntersecting || e.boundingClientRect.top < 0))
        surPrix.observe(prix)
        surFin.observe(fin)
        return () => { surPrix.disconnect(); surFin.disconnect() }
    }, [product])

    if (loading) {
        return (
            <div role="status" className="container mx-auto flex min-h-[60vh] items-center justify-center gap-3 px-4 font-geist text-base text-rg-ardoise">
                <Rotation taille={20} />{t('Chargement')}
            </div>
        )
    }

    if (!product) {
        return (
            <div className="container mx-auto flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center font-geist text-rg-encre">
                <Sac taille={48} className="text-slate-400" />
                <h1 className="font-display text-3xl font-semibold">{t('Pièce introuvable')}</h1>
                <Link href="/boutique" className={`inline-flex min-h-11 items-center gap-2 font-semibold text-rg-vert-fonce underline underline-offset-4 ${FOCUS}`}>
                    {t('Retour à la boutique')}<Fleche />
                </Link>
            </div>
        )
    }

    const nom = t(nomPiece(product.title))
    const description = product.description ? t(descriptionPiece(product.description)) : ''
    const longue = (product.long_description || '').trim()
    const prix = prixUnitaire(product)
    const prixBarre = prix < product.price ? product.price : undefined
    const epuise = product.stock <= 0
    const images = product.images?.length ? product.images : []
    const plusieursPhotos = images.length > 1
    const barre = !epuise && !prixVisible && !finAtteinte
    const categorie = product.category && product.category !== 'general' ? product.category : ''
    const dispo = epuise
        ? t('Pièce vendue')
        : product.stock === 1 ? t('Pièce unique : 1 exemplaire disponible') : t('{n} exemplaires disponibles', { n: product.stock })

    return (
        <div className="bg-white font-geist text-rg-encre">
            <section aria-labelledby="t-produit" className="container mx-auto grid items-start gap-6 px-4 pb-12 pt-2 md:grid-cols-2 md:gap-8 md:pb-16 xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] xl:gap-16 xl:pb-24">
                {/* Galerie : photos en 4:5, jamais recadrées en carré */}
                <div className={`flex flex-col gap-3 md:gap-4 ${plusieursPhotos ? 'xl:grid xl:grid-cols-[80px_minmax(0,1fr)] xl:items-start' : ''}`}>
                    {plusieursPhotos && (
                        <div role="group" aria-label={t('Photos de la pièce')} className="order-2 flex gap-3 xl:order-none xl:flex-col">
                            {images.map((src, i) => (
                                <button
                                    key={`${src}-${i}`}
                                    type="button"
                                    aria-pressed={i === currentImage}
                                    aria-label={t('Photo {n} sur {total}', { n: i + 1, total: images.length })}
                                    onClick={() => setCurrentImage(i)}
                                    className={`relative aspect-[4/5] w-16 shrink-0 overflow-hidden rounded-xl border-[1.5px] bg-white md:w-[72px] xl:w-20 ${FOCUS} ${i === currentImage ? 'border-rg-encre' : 'border-slate-200 hover:border-slate-400'}`}
                                >
                                    <Image src={src} alt="" fill sizes="80px" className="object-cover" />
                                </button>
                            ))}
                        </div>
                    )}
                    <figure className="relative -mx-4 aspect-[4/5] overflow-hidden bg-white md:mx-0 md:rounded-3xl md:border md:border-slate-200">
                        {images.length > 0 ? (
                            <AnimatePresence initial={false}>
                                <motion.div
                                    key={currentImage}
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    transition={{ duration: 0.42, ease: EASE }}
                                    className="absolute inset-0"
                                >
                                    <Image
                                        src={images[currentImage]}
                                        alt={plusieursPhotos ? t('{nom}, photo {n}', { nom, n: currentImage + 1 }) : nom}
                                        fill
                                        priority={currentImage === 0}
                                        sizes="(min-width: 768px) 50vw, 100vw"
                                        className="object-cover"
                                    />
                                </motion.div>
                            </AnimatePresence>
                        ) : (
                            <div className="flex h-full items-center justify-center text-slate-400"><Sac taille={64} /></div>
                        )}
                    </figure>
                </div>

                {/* Encadré d'achat, collant à partir de la tablette */}
                <div className="flex flex-col gap-5 md:sticky md:top-28">
                    <div>
                        <h1 id="t-produit" className="font-display text-[34px] font-semibold leading-[1.08] tracking-[-0.025em] md:text-[40px] xl:text-[52px]">
                            {nom}
                        </h1>
                        {description && <p className="mt-2 text-base text-rg-ardoise md:text-lg">{description}</p>}
                    </div>

                    <div ref={prixRef} className="flex flex-wrap items-end justify-between gap-4">
                        <PrixPiece montant={prix} prixBarre={prixBarre} devise={product.currency} taille="fiche" />
                        <ChoixDevise />
                    </div>

                    <p className={`flex items-center gap-2 text-base font-medium ${epuise ? 'text-rg-ardoise' : 'text-rg-vert-fonce'}`}>
                        {!epuise && <Coche taille={20} />}{dispo}
                    </p>

                    {product.stock > 1 && (
                        <div className="flex flex-wrap items-center gap-4">
                            <span id="t-quantite" className="text-base text-slate-600">{t('Quantité')}</span>
                            <div role="group" aria-labelledby="t-quantite" className="inline-flex items-center rounded-full border border-slate-300">
                                <button
                                    type="button"
                                    onClick={() => setQuantity(q => Math.max(1, q - 1))}
                                    disabled={quantity <= 1}
                                    aria-label={t('Diminuer la quantité')}
                                    className={`grid size-11 place-items-center rounded-full text-rg-encre disabled:text-slate-400 ${FOCUS}`}
                                >
                                    <Moins />
                                </button>
                                <span aria-live="polite" className="min-w-10 text-center text-base font-semibold tabular-nums">{quantity}</span>
                                <button
                                    type="button"
                                    onClick={() => setQuantity(q => Math.min(product.stock, q + 1))}
                                    disabled={quantity >= product.stock}
                                    aria-label={t('Augmenter la quantité')}
                                    className={`grid size-11 place-items-center rounded-full text-rg-encre disabled:text-slate-400 ${FOCUS}`}
                                >
                                    <Plus />
                                </button>
                            </div>
                            {quantity > 1 && (
                                <span className="text-base tabular-nums text-slate-600">
                                    {t('Total {montant}', { montant: formater(prix * quantity, product.currency).principal })}
                                </span>
                            )}
                        </div>
                    )}

                    <div className="grid gap-3">
                        <BoutonPanier product={product} quantite={quantity} taille="fiche" className="w-full" />
                        {!epuise && (
                            <button
                                type="button"
                                onClick={() => setIsPaymentOpen(true)}
                                className={`inline-flex min-h-14 w-full items-center justify-center rounded-full border-[1.5px] border-rg-vert bg-white px-6 text-[17px] font-semibold text-rg-vert-fonce hover:bg-rg-vert hover:text-white ${FOCUS}`}
                            >
                                {t('Acheter maintenant')}
                            </button>
                        )}
                    </div>

                    <div>
                        <h2 className="mb-2 text-lg font-semibold">{t('Livraison et paiement')}</h2>
                        <dl className="border-b border-slate-200">
                            <LignesLivraison classeLigne={LIGNE} classeTerme="text-base text-slate-600" classeValeur="text-base" />
                            {moyens.length > 0 && (
                                <div className={LIGNE}>
                                    <dt className="text-base text-slate-600">{t('Paiement')}</dt>
                                    <dd className="text-base">{t(listeOu(moyens))}</dd>
                                </div>
                            )}
                        </dl>
                    </div>
                </div>
            </section>

            <section aria-labelledby={longue ? 't-propos' : 't-carac'} className="container mx-auto px-4">
                <div className={`grid gap-10 border-t border-slate-200 py-12 md:py-16 xl:gap-16 xl:py-24 ${longue ? 'xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]' : ''}`}>
                    {longue && (
                        <div>
                            <h2 id="t-propos" className="font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] md:text-4xl">{t('À propos de la pièce')}</h2>
                            <p className="mt-5 max-w-[58ch] whitespace-pre-line text-[17px] leading-relaxed text-rg-ardoise md:text-[19px]">{t(longue)}</p>
                        </div>
                    )}
                    <div>
                        <h2 id="t-carac" className="mb-3 text-lg font-semibold">{t('Caractéristiques')}</h2>
                        {/* Seules les lignes renseignées s'affichent (dimensions, poids, artiste : pas encore en base) */}
                        <dl className="border-b border-slate-200">
                            {categorie && (
                                <div className={LIGNE}>
                                    <dt className="text-base text-slate-600">{t('Catégorie')}</dt>
                                    <dd className="text-base">{t(categorie)}</dd>
                                </div>
                            )}
                            {!epuise && (
                                <div className={LIGNE}>
                                    <dt className="text-base text-slate-600">{t('Exemplaires')}</dt>
                                    <dd className="text-base tabular-nums">{product.stock === 1 ? t('1, pièce unique') : product.stock}</dd>
                                </div>
                            )}
                        </dl>
                    </div>
                </div>
            </section>

            <ProductReviews productId={productId} pieceUnique={product.stock <= 1} />

            {/* Repère : la barre d'achat s'efface en arrivant aux pièces suggérées */}
            <div ref={finRef} aria-hidden />
            <RelatedProducts currentProduct={product} />

            <AnimatePresence>
                {barre && (
                    <motion.div
                        role="region"
                        aria-label={t('Achat rapide')}
                        initial={{ y: 140, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 140, opacity: 0 }}
                        transition={{ duration: 0.42, ease: EASE }}
                        className="fixed inset-x-3 bottom-24 z-40 flex items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white py-3 pl-4 pr-3 shadow-xl shadow-rg-encre/15 md:hidden"
                    >
                        <PrixPiece montant={prix} devise={product.currency} taille="barre" />
                        <BoutonPanier product={product} quantite={quantity} taille="barre" className="max-w-[220px] flex-1" />
                    </motion.div>
                )}
            </AnimatePresence>

            <PaymentModal
                product={product}
                quantity={quantity}
                isOpen={isPaymentOpen}
                onClose={() => setIsPaymentOpen(false)}
            />
        </div>
    )
}

/* ─── Pièces suggérées ─────────────────────────────────────────── */
function RelatedProducts({ currentProduct }: { currentProduct: Product }) {
    const { t } = useTranslation()
    const [related, setRelated] = useState<Product[]>([])

    useEffect(() => {
        fetch('/api/products')
            .then(res => res.json())
            .then(data => {
                if (data.products) {
                    const filtered = (data.products as Product[])
                        .filter(p => p.id !== currentProduct.id && p.is_active)
                        .filter(p => p.category.toLowerCase() === currentProduct.category.toLowerCase())
                        .slice(0, 4)
                    if (filtered.length < 4) {
                        const others = (data.products as Product[])
                            .filter(p => p.id !== currentProduct.id && p.is_active && !filtered.some(f => f.id === p.id))
                            .slice(0, 4 - filtered.length)
                        filtered.push(...others)
                    }
                    setRelated(filtered)
                }
            })
            .catch(() => { })
    }, [currentProduct.id, currentProduct.category])

    if (related.length === 0) return null

    return (
        <section aria-labelledby="t-suggestions" className="container mx-auto px-4 pb-16 md:pb-24">
            <div className="border-t border-slate-200 pt-12 md:pt-16">
                <h2 id="t-suggestions" className="mb-6 font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] md:mb-10 md:text-4xl">
                    {t('Vous aimerez aussi')}
                </h2>
                <ul className="grid grid-cols-2 gap-x-3 gap-y-8 md:gap-x-5 md:gap-y-10 xl:grid-cols-4 xl:gap-x-6">
                    {related.map(p => (
                        <li key={p.id} className="min-w-0"><ProductCard product={p} /></li>
                    ))}
                </ul>
            </div>
        </section>
    )
}
