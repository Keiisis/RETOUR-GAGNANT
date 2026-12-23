import type { Metadata } from 'next'
import Link from 'next/link'
import { T } from '@/lib/translation'
import { Coche, Fleche } from '@/components/ui/pictos'

export const metadata: Metadata = {
    title: 'Merci',
    description: 'Votre message a bien été envoyé. Notre équipe vous contactera sous 24 h.',
    robots: { index: false, follow: false },
}

// Page Merci (passe Unslop UI du 01/12/2026) : plus de dégradé tricolore, de
// filet décoratif ni de « 9 solutions » (il y a 13 services, nombre retiré).
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
const LIEN = `group flex min-h-16 items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-left transition-colors hover:border-rg-vert/40 active:bg-slate-50 ${FOCUS}`

export default function MerciPage() {
    return (
        <section className="flex min-h-[70svh] items-center bg-white px-5 py-20 font-geist text-rg-encre md:px-8">
            <div className="mx-auto w-full max-w-2xl">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-rg-vert/10 text-rg-vert" aria-hidden><Coche taille={24} /></span>
                <h1 className="mt-6 font-display text-4xl font-semibold leading-tight md:text-5xl">
                    <T>Merci pour votre message</T>
                </h1>
                <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-slate-600">
                    <T>Nous avons bien reçu votre demande. Un membre de notre équipe vous contactera sous</T> <strong className="font-semibold text-rg-encre"><T>24 heures</T></strong>.
                </p>

                <h2 className="mt-10 text-sm font-semibold text-slate-600"><T>En attendant</T></h2>
                <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                    <li>
                        <Link href="/services" className={LIEN}>
                            <span><span className="block font-semibold"><T>Nos services</T></span><span className="mt-0.5 block text-[13px] text-slate-600"><T>Nationalité, logement, entreprise, racines</T></span></span>
                            <Fleche className="shrink-0 text-rg-vert" />
                        </Link>
                    </li>
                    <li>
                        <Link href="/blog" className={LIEN}>
                            <span><span className="block font-semibold"><T>Notre blog</T></span><span className="mt-0.5 block text-[13px] text-slate-600"><T>Guides et conseils</T></span></span>
                            <Fleche className="shrink-0 text-rg-vert" />
                        </Link>
                    </li>
                    <li className="sm:col-span-2">
                        <Link href="/rendez-vous" className={LIEN}>
                            <span><span className="block font-semibold"><T>Prendre rendez-vous</T></span><span className="mt-0.5 block text-[13px] text-slate-600"><T>Premier appel de 15 min gratuit</T></span></span>
                            <Fleche className="shrink-0 text-rg-vert" />
                        </Link>
                    </li>
                </ul>
            </div>
        </section>
    )
}
