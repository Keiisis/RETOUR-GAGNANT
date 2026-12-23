'use client'

import { useEffect } from 'react'
import Link from 'next/link'

// Page d'erreur (passe Unslop UI du 01/12/2026). Plus de « notre équipe
// technique a été notifiée » : aucune notification n'est envoyée, l'erreur
// est seulement journalisée dans la console.
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'

export default function GlobalError({
    error,
    reset,
}: {
    error: Error & { digest?: string }
    reset: () => void
}) {
    useEffect(() => {
        console.error('Erreur globale:', error)
    }, [error])

    return (
        <section className="flex min-h-[70svh] items-center bg-white px-5 py-20 font-geist text-rg-encre md:px-8">
            <div className="mx-auto w-full max-w-2xl">
                <h1 className="font-display text-4xl font-semibold leading-tight md:text-5xl">Une erreur est survenue</h1>
                <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-slate-600">
                    La page n&apos;a pas pu s&apos;afficher. Vous pouvez réessayer ou revenir à l&apos;accueil.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                    <button type="button" onClick={reset} className={`inline-flex h-12 items-center rounded-full bg-rg-vert px-6 font-semibold text-white transition-colors hover:bg-rg-vert-fonce active:bg-rg-foret ${FOCUS}`}>
                        Réessayer
                    </button>
                    <Link href="/" className={`inline-flex h-12 items-center rounded-full border border-slate-300 bg-white px-6 font-semibold transition-colors hover:border-rg-vert active:bg-slate-50 ${FOCUS}`}>
                        Retour à l&apos;accueil
                    </Link>
                </div>
                {error.digest && (
                    <p className="mt-8 font-mono text-[13px] text-slate-500">Référence : {error.digest}</p>
                )}
            </div>
        </section>
    )
}
