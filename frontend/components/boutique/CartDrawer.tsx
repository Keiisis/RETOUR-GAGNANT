'use client'

// Panneau du panier (fond blanc, pictos maison). Seul endroit où l'on retire
// une pièce : bouton « Retirer » sur chaque ligne.

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { useTranslation } from '@/lib/translation'
import { useCart } from '@/lib/store/cartStore'
import { Croix, Fleche, Moins, Plus, Sac } from '@/components/ui/pictos'
import { CartCheckoutModal } from './CartCheckoutModal'
import { PrixPiece } from './Devise'
import { nomPiece, prixUnitaire } from './vitrine'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
const EASE = [0.16, 1, 0.3, 1] as const

export function CartDrawer() {
    const { t } = useTranslation()
    const { items, removeItem, updateQuantity, clearCart, itemCount, totalAmount, isOpen, closeCart } = useCart()
    const [showCheckout, setShowCheckout] = useState(false)
    const fermerRef = useRef<HTMLButtonElement>(null)

    // Ouvert : focus sur « Fermer », Échap ferme, le focus revient ensuite où il était.
    useEffect(() => {
        if (!isOpen) return
        const avant = document.activeElement instanceof HTMLElement ? document.activeElement : null
        fermerRef.current?.focus()
        const echap = (e: KeyboardEvent) => { if (e.key === 'Escape') closeCart() }
        window.addEventListener('keydown', echap)
        return () => {
            window.removeEventListener('keydown', echap)
            avant?.focus()
        }
    }, [isOpen, closeCart])

    return (
        <>
            <AnimatePresence>
                {isOpen && (
                    <>
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 z-[900] bg-rg-encre/50"
                            onClick={closeCart}
                            aria-hidden
                        />

                        <motion.div
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="t-panier"
                            initial={{ x: '100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '100%' }}
                            transition={{ duration: 0.42, ease: EASE }}
                            className="fixed right-0 top-0 z-[901] flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white font-geist text-rg-encre shadow-2xl"
                        >
                            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
                                <div>
                                    <h2 id="t-panier" className="font-display text-2xl font-semibold tracking-[-0.02em]">{t('Panier')}</h2>
                                    <p className="text-base text-slate-600">
                                        {itemCount > 1 ? t('{count} pièces', { count: itemCount }) : t('{count} pièce', { count: itemCount })}
                                    </p>
                                </div>
                                <button
                                    ref={fermerRef}
                                    type="button"
                                    onClick={closeCart}
                                    aria-label={t('Fermer le panier')}
                                    className={`grid size-11 place-items-center rounded-full border border-slate-200 hover:border-rg-encre ${FOCUS}`}
                                >
                                    <Croix taille={20} />
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto px-5">
                                {items.length === 0 ? (
                                    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                                        <Sac taille={40} className="text-slate-400" />
                                        <p className="text-lg font-semibold">{t('Votre panier est vide')}</p>
                                        <Link
                                            href="/boutique"
                                            onClick={closeCart}
                                            className={`inline-flex min-h-11 items-center gap-2 font-semibold text-rg-vert-fonce underline underline-offset-4 ${FOCUS}`}
                                        >
                                            {t('Voir la boutique')}<Fleche />
                                        </Link>
                                    </div>
                                ) : (
                                    <ul>
                                        {items.map(item => {
                                            const nom = t(nomPiece(item.title))
                                            const max = item.max_stock || 99
                                            return (
                                                <li key={item.id} className="flex gap-4 border-b border-slate-200 py-4">
                                                    {item.image_url && (
                                                        <div className="relative aspect-[4/5] w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200">
                                                            <Image src={item.image_url} alt="" fill sizes="80px" className="object-cover" />
                                                        </div>
                                                    )}
                                                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                                                        <p className="font-display text-lg font-semibold leading-tight">{nom}</p>
                                                        <PrixPiece montant={prixUnitaire(item) * item.quantity} devise={item.currency} taille="barre" />
                                                        <div className="mt-1 flex flex-wrap items-center gap-3">
                                                            {max > 1 && (
                                                                <div role="group" aria-label={t('Quantité')} className="inline-flex items-center rounded-full border border-slate-300">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => updateQuantity(item.id, item.quantity - 1)}
                                                                        aria-label={t('Diminuer la quantité')}
                                                                        className={`grid size-11 place-items-center rounded-full ${FOCUS}`}
                                                                    >
                                                                        <Moins />
                                                                    </button>
                                                                    <span aria-live="polite" className="min-w-8 text-center text-base font-semibold tabular-nums">{item.quantity}</span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => updateQuantity(item.id, item.quantity + 1)}
                                                                        disabled={item.quantity >= max}
                                                                        aria-label={t('Augmenter la quantité')}
                                                                        className={`grid size-11 place-items-center rounded-full disabled:text-slate-400 ${FOCUS}`}
                                                                    >
                                                                        <Plus />
                                                                    </button>
                                                                </div>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => removeItem(item.id)}
                                                                aria-label={t('Retirer {nom} du panier', { nom })}
                                                                className={`min-h-11 text-base font-medium text-rg-ardoise underline underline-offset-4 hover:text-rg-rouge ${FOCUS}`}
                                                            >
                                                                {t('Retirer')}
                                                            </button>
                                                        </div>
                                                    </div>
                                                </li>
                                            )
                                        })}
                                    </ul>
                                )}
                            </div>

                            {items.length > 0 && (
                                <div className="flex flex-col gap-4 border-t border-slate-200 px-5 py-5">
                                    <div className="flex items-start justify-between gap-4">
                                        <span className="text-lg font-semibold">{t('Total')}</span>
                                        <PrixPiece montant={totalAmount} devise={items[0]?.currency} taille="barre" className="items-end text-right" />
                                    </div>
                                    <p className="text-base text-slate-600">{t('Livraison ajoutée selon le pays, à l’étape suivante.')}</p>
                                    <button
                                        type="button"
                                        onClick={() => { closeCart(); setShowCheckout(true) }}
                                        className={`inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-rg-vert px-6 text-[17px] font-semibold text-white hover:bg-rg-vert-fonce ${FOCUS}`}
                                    >
                                        {t('Commander')}<Fleche />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={clearCart}
                                        className={`min-h-11 self-center text-base text-slate-600 underline underline-offset-4 hover:text-rg-rouge ${FOCUS}`}
                                    >
                                        {t('Vider le panier')}
                                    </button>
                                </div>
                            )}
                        </motion.div>
                    </>
                )}
            </AnimatePresence>

            {showCheckout && (
                <CartCheckoutModal
                    isOpen={showCheckout}
                    onClose={() => setShowCheckout(false)}
                />
            )}
        </>
    )
}
