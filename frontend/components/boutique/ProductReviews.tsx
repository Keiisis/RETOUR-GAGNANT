'use client'

// Avis d'une pièce (fond blanc, pictos maison). Une pièce unique sans avis
// n'affiche pas ce bloc : il n'y aurait rien à lire.

import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useTranslation, T } from '@/lib/translation'
import { Coche, Etoile, Fleche, Rotation } from '@/components/ui/pictos'
import ConsentCheckbox from '@/components/shared/ConsentCheckbox'

interface Review {
    id: string
    product_id: string
    reviewer_name: string
    rating: number
    comment: string
    is_verified: boolean
    created_at: string
}

interface ProductReviewsProps {
    productId: string
    /** Pièce en un seul exemplaire : sans avis, le bloc est masqué. */
    pieceUnique?: boolean
}

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
const CHAMP = 'min-h-12 w-full rounded-xl border-[1.5px] border-slate-400 bg-white px-4 text-base text-rg-encre placeholder:text-slate-500 focus-visible:border-rg-vert focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-rg-vert'

function Etoiles({ valeur, taille = 16 }: { valeur: number; taille?: number }) {
    return (
        <span className="flex items-center gap-0.5 text-rg-vert-fonce">
            {[1, 2, 3, 4, 5].map(i => <Etoile key={i} taille={taille} plein={i <= Math.round(valeur)} />)}
        </span>
    )
}

export function ProductReviews({ productId, pieceUnique = false }: ProductReviewsProps) {
    const { t } = useTranslation()
    const [reviews, setReviews] = useState<Review[]>([])
    const [loading, setLoading] = useState(true)
    const [showForm, setShowForm] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [submitted, setSubmitted] = useState(false)

    // Form state
    const [name, setName] = useState('')
    const [rating, setRating] = useState(0)
    const [hoverRating, setHoverRating] = useState(0)
    const [comment, setComment] = useState('')
    const [formError, setFormError] = useState('')

    const fetchReviews = useCallback(async () => {
        try {
            const res = await fetch(`/api/products/${productId}/reviews`)
            const data = await res.json()
            if (data.reviews) setReviews(data.reviews)
        } catch {
            /* ignore */
        } finally {
            setLoading(false)
        }
    }, [productId])

    useEffect(() => {
        fetchReviews()
    }, [fetchReviews])

    const averageRating = reviews.length > 0
        ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
        : 0

    const ratingDistribution = [5, 4, 3, 2, 1].map(star => ({
        star,
        count: reviews.filter(r => r.rating === star).length,
        pct: reviews.length > 0
            ? Math.round((reviews.filter(r => r.rating === star).length / reviews.length) * 100)
            : 0,
    }))

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setFormError('')

        if (!name.trim()) { setFormError(t('Veuillez saisir votre nom')); return }
        if (rating === 0) { setFormError(t('Veuillez sélectionner une note')); return }

        setSubmitting(true)
        try {
            const res = await fetch(`/api/products/${productId}/reviews`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reviewer_name: name, rating, comment }),
            })
            const data = await res.json()
            if (data.success) {
                setSubmitted(true)
                setName('')
                setRating(0)
                setComment('')
                await fetchReviews()
                setTimeout(() => {
                    setSubmitted(false)
                    setShowForm(false)
                }, 3000)
            } else {
                setFormError(data.error || t('Une erreur est survenue'))
            }
        } catch {
            setFormError(t('Erreur de connexion'))
        } finally {
            setSubmitting(false)
        }
    }

    const formatDate = (dateStr: string) =>
        new Date(dateStr).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

    if (loading) return null
    if (reviews.length === 0 && pieceUnique) return null

    const libelleNote = (n: number) => n === 1 ? t('Mauvais') : n === 2 ? t('Passable') : n === 3 ? t('Bien') : n === 4 ? t('Très bien') : t('Excellent')

    return (
        <section aria-labelledby="t-avis" className="container mx-auto px-4 font-geist text-rg-encre">
            <div className="border-t border-slate-200 py-12 md:py-16">
                <div className="flex flex-col items-start justify-between gap-5 md:flex-row md:items-center">
                    <div>
                        <h2 id="t-avis" className="font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] md:text-4xl">{t('Avis')}</h2>
                        {reviews.length > 0 ? (
                            <div className="mt-3 flex items-center gap-3">
                                <span className="font-display text-4xl font-semibold tabular-nums">{averageRating.toFixed(1).replace('.', ',')}</span>
                                <div>
                                    <Etoiles valeur={averageRating} taille={18} />
                                    <p className="mt-1 text-base text-slate-600">
                                        {reviews.length > 1 ? t('{count} avis', { count: reviews.length }) : t('1 avis')}
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <p className="mt-2 text-base text-rg-ardoise">{t('Aucun avis publié pour cette pièce.')}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowForm(!showForm)}
                        aria-expanded={showForm}
                        className={`inline-flex min-h-12 items-center rounded-full border-[1.5px] border-rg-vert bg-white px-6 text-base font-semibold text-rg-vert-fonce hover:bg-rg-vert hover:text-white ${FOCUS}`}
                    >
                        {showForm ? t('Fermer') : t('Donner mon avis')}
                    </button>
                </div>

                {reviews.length > 0 && (
                    <ul className="mt-8 grid max-w-xl grid-cols-5 gap-3">
                        {ratingDistribution.map(rd => (
                            <li key={rd.star} className="flex flex-col gap-1.5">
                                <span className="flex items-center justify-center gap-1 text-[15px] text-slate-600">
                                    <span className="font-semibold">{rd.star}</span><Etoile taille={12} plein />
                                    <span className="sr-only">{t('{count} avis', { count: rd.count })}</span>
                                </span>
                                <span className="block h-1.5 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden>
                                    <motion.span
                                        className="block h-full w-full origin-left rounded-full bg-rg-vert"
                                        initial={{ scaleX: 0 }}
                                        animate={{ scaleX: rd.pct / 100 }}
                                        transition={{ duration: 0.8, delay: 0.1 * rd.star }}
                                    />
                                </span>
                                <span className="text-center text-[15px] tabular-nums text-slate-600" aria-hidden>{rd.count}</span>
                            </li>
                        ))}
                    </ul>
                )}

                <AnimatePresence>
                    {showForm && (
                        <motion.div
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 12 }}
                            className="mt-8"
                        >
                            {submitted ? (
                                <div role="status" className="flex flex-col items-start gap-2 rounded-3xl border border-slate-200 p-6 md:p-8">
                                    <Coche taille={32} className="text-rg-vert" />
                                    <p className="text-lg font-semibold"><T>Merci pour votre avis !</T></p>
                                    <p className="text-base text-rg-ardoise"><T>Votre retour nous aide à nous améliorer.</T></p>
                                </div>
                            ) : (
                                <form onSubmit={handleSubmit} className="flex max-w-2xl flex-col gap-6 rounded-3xl border border-slate-200 p-6 md:p-8">
                                    <h3 className="text-lg font-semibold"><T>Partagez votre expérience</T></h3>

                                    <fieldset>
                                        <legend className="mb-2 text-base font-medium"><T>Votre note *</T></legend>
                                        <div className="flex flex-wrap items-center gap-1">
                                            {[1, 2, 3, 4, 5].map(i => (
                                                <button
                                                    key={i}
                                                    type="button"
                                                    aria-pressed={rating === i}
                                                    aria-label={`${i} / 5, ${libelleNote(i)}`}
                                                    onMouseEnter={() => setHoverRating(i)}
                                                    onMouseLeave={() => setHoverRating(0)}
                                                    onClick={() => setRating(i)}
                                                    className={`grid size-11 place-items-center rounded-full text-rg-vert-fonce ${FOCUS}`}
                                                >
                                                    <Etoile taille={28} plein={i <= (hoverRating || rating)} />
                                                </button>
                                            ))}
                                            {rating > 0 && <span className="ml-2 text-base font-medium text-slate-600">{libelleNote(rating)}</span>}
                                        </div>
                                    </fieldset>

                                    <div className="flex flex-col gap-1.5">
                                        <label htmlFor="review-name" className="text-base font-medium"><T>Votre nom *</T></label>
                                        <input
                                            id="review-name"
                                            type="text"
                                            value={name}
                                            onChange={e => setName(e.target.value)}
                                            placeholder={t('Votre nom')}
                                            autoComplete="name"
                                            className={CHAMP}
                                        />
                                    </div>

                                    <div className="flex flex-col gap-1.5">
                                        <label htmlFor="review-comment" className="text-base font-medium"><T>Votre commentaire</T></label>
                                        <textarea
                                            id="review-comment"
                                            value={comment}
                                            onChange={e => setComment(e.target.value)}
                                            placeholder={t('Racontez-nous votre expérience...')}
                                            rows={4}
                                            className={`${CHAMP} resize-none py-3`}
                                        />
                                    </div>

                                    {formError && <p role="alert" className="text-base font-medium text-rg-rouge">{formError}</p>}

                                    <ConsentCheckbox id="review-consent" purpose={t('afin de publier mon avis sur ce produit')} className="!text-base !text-rg-ardoise" />

                                    <button
                                        type="submit"
                                        disabled={submitting}
                                        className={`inline-flex min-h-12 items-center justify-center gap-2 self-start rounded-full bg-rg-vert px-6 text-base font-semibold text-white hover:bg-rg-vert-fonce disabled:opacity-60 ${FOCUS}`}
                                    >
                                        {submitting ? <Rotation /> : <Fleche />}
                                        {submitting ? t('Envoi...') : t('Publier mon avis')}
                                    </button>
                                </form>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>

                {reviews.length > 0 && (
                    <ul className="mt-8 border-t border-slate-200">
                        {reviews.map(review => (
                            <li key={review.id} className="border-b border-slate-200 py-5">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <p className="flex flex-wrap items-center gap-2 text-base font-semibold">
                                            {review.reviewer_name}
                                            {review.is_verified && (
                                                <span className="inline-flex items-center gap-1 text-base font-medium text-rg-vert-fonce">
                                                    <Coche taille={16} /><T>Vérifié</T>
                                                </span>
                                            )}
                                        </p>
                                        <p className="text-base text-slate-600">{formatDate(review.created_at)}</p>
                                    </div>
                                    <span className="flex items-center gap-2">
                                        <Etoiles valeur={review.rating} taille={16} />
                                        <span className="sr-only">{t('{n} sur 5', { n: review.rating })}</span>
                                    </span>
                                </div>
                                {review.comment && <p className="mt-2 max-w-[65ch] text-base leading-relaxed text-rg-ardoise">{review.comment}</p>}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    )
}
