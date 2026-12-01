'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import { T } from '@/lib/translation'

/**
 * Bandeau cookies : barre fine en bas de l'écran (audit du 28/11/2026 : la
 * carte couvrait un tiers de l'écran mobile et cachait les boutons du hero).
 * Une ligne de texte, deux boutons de 44 px de haut, rien d'autre.
 */
export default function CookieConsent() {
    const [visible, setVisible] = useState(false)

    useEffect(() => {
        const consent = localStorage.getItem('rg_cookie_consent')
        if (!consent) {
            const timer = setTimeout(() => setVisible(true), 2000)
            return () => clearTimeout(timer)
        }
    }, [])

    const choisir = (choix: 'accepted' | 'refused') => {
        localStorage.setItem('rg_cookie_consent', choix)
        setVisible(false)
    }

    return (
        <AnimatePresence>
            {visible && (
                <motion.div
                    role="region"
                    aria-label="Cookies"
                    initial={{ y: '100%' }}
                    animate={{ y: 0 }}
                    exit={{ y: '100%' }}
                    transition={{ duration: 0.3, ease: 'easeOut' }}
                    className="fixed inset-x-0 bottom-0 z-[9999] border-t border-white/10 bg-[#0d1a12] pb-[env(safe-area-inset-bottom)]"
                >
                    <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:gap-6">
                        <p className="flex-1 font-geist text-sm leading-snug text-white/90">
                            <T>Nous utilisons des cookies pour mesurer l&apos;audience et améliorer le site.</T>{' '}
                            <Link href="/confidentialite" className="font-semibold text-[#FCD116] underline underline-offset-2">
                                <T>En savoir plus</T>
                            </Link>
                        </p>
                        <div className="flex shrink-0 gap-2">
                            <button
                                onClick={() => choisir('refused')}
                                className="h-11 flex-1 rounded-full border border-white/30 px-5 font-geist text-sm font-semibold text-white transition-colors hover:bg-white/10 sm:flex-none"
                            >
                                <T>Refuser</T>
                            </button>
                            <button
                                onClick={() => choisir('accepted')}
                                className="h-11 flex-1 rounded-full bg-[#008751] px-5 font-geist text-sm font-semibold text-white transition-colors hover:bg-[#006B40] sm:flex-none"
                            >
                                <T>Accepter</T>
                            </button>
                        </div>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
