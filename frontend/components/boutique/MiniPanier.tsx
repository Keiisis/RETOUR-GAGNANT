'use client'

// Barre du panier (reprise de la maquette C) : monte du bas au premier ajout,
// sur toutes les tailles d'écran. Sur téléphone et tablette elle se tient
// au-dessus des boutons flottants du site (assistant à droite, musique à gauche).

import { AnimatePresence, motion } from 'framer-motion'
import { useCart } from '@/lib/store/cartStore'
import { useTranslation } from '@/lib/translation'
import { Fleche } from '@/components/ui/pictos'
import { usePrixBoutique } from './Devise'

export function MiniPanier() {
    const { t } = useTranslation()
    const itemCount = useCart(s => s.itemCount)
    const totalAmount = useCart(s => s.totalAmount)
    const devise = useCart(s => s.items[0]?.currency)
    const openCart = useCart(s => s.openCart)
    const { prix } = usePrixBoutique()

    return (
        <AnimatePresence>
            {itemCount > 0 && (
                <motion.div
                    role="region"
                    aria-label={t('Panier')}
                    initial={{ y: 140, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: 140, opacity: 0 }}
                    transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                    className="fixed inset-x-3 bottom-24 z-40 mx-auto flex items-center gap-3 rounded-3xl bg-rg-foret py-3 pl-4 pr-3 text-white shadow-xl shadow-rg-encre/20 md:inset-x-0 md:bottom-6 md:w-[560px] md:gap-6 md:pl-6 xl:w-[720px]"
                >
                    <p className="flex min-w-0 flex-1 flex-col leading-tight" aria-live="polite">
                        <strong className="text-[17px] font-semibold">
                            {itemCount > 1 ? t('{n} pièces', { n: itemCount }) : t('1 pièce')}
                            <span className="hidden md:inline"> {t('dans le panier')}</span>
                        </strong>
                        <span className="text-[15px] tabular-nums text-white/85">
                            {t('Total {montant}', { montant: prix(totalAmount, devise).principal })}
                            <span className="hidden md:inline">{t(', livraison en plus')}</span>
                        </span>
                    </p>
                    <button
                        type="button"
                        onClick={openCart}
                        className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-rg-vert px-4 text-base font-semibold text-white hover:bg-rg-vert-fonce focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or md:px-6"
                    >
                        {t('Voir le panier')}<Fleche />
                    </button>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
