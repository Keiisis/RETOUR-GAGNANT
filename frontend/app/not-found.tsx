import Link from 'next/link'
import { Fleche } from '@/components/ui/pictos'

// Page 404 (passe Unslop UI du 01/12/2026) : même langage que les pages
// services ; plus de dégradés, halos, « 404 » en dégradé ni icônes de pack.
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'

export default function NotFound() {
    return (
        <section className="flex min-h-[70svh] items-center bg-white px-5 py-20 font-geist text-rg-encre md:px-8">
            <div className="mx-auto w-full max-w-2xl">
                <p className="font-display text-7xl font-semibold leading-none text-rg-vert tabular-nums md:text-8xl">404</p>
                <h1 className="mt-6 font-display text-4xl font-semibold leading-tight md:text-5xl">Page introuvable</h1>
                <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-slate-600">
                    La page que vous cherchez n&apos;existe pas ou a été déplacée.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                    <Link href="/" className="inline-flex h-12 items-center gap-2 rounded-full bg-rg-vert px-6 font-semibold text-white transition-colors hover:bg-rg-vert-fonce active:bg-rg-foret focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert">
                        Retour à l&apos;accueil <Fleche />
                    </Link>
                    <Link href="/services" className={`inline-flex h-12 items-center rounded-full border border-slate-300 bg-white px-6 font-semibold transition-colors hover:border-rg-vert active:bg-slate-50 ${FOCUS}`}>
                        Nos services
                    </Link>
                </div>
                <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-2 border-t border-slate-200 pt-6 text-[15px]">
                    <li><Link href="/contact" className={`inline-flex min-h-11 items-center text-slate-600 underline-offset-4 hover:text-rg-vert hover:underline ${FOCUS}`}>Contact</Link></li>
                    <li><Link href="/rendez-vous" className={`inline-flex min-h-11 items-center text-slate-600 underline-offset-4 hover:text-rg-vert hover:underline ${FOCUS}`}>Prendre rendez-vous</Link></li>
                </ul>
            </div>
        </section>
    )
}
