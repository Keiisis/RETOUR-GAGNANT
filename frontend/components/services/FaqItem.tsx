import { Chevron } from '@/components/ui/pictos'
import { faqLd, ldJson } from '@/lib/seo'

// Question fréquente des pages de services : <details> natif (03/12/2026). La
// réponse est dans le HTML dès le rendu serveur, repliée par le navigateur ;
// avant, elle n'était montée qu'à l'ouverture, donc invisible pour Google.
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'

export default function FaqItem({ q, r }: { q: string; r: string }) {
    return (
        <details className="group overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <summary className={`flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50 active:bg-slate-100 [&::-webkit-details-marker]:hidden ${FOCUS}`}>
                <span className="text-[15px] font-semibold">{q}</span>
                <Chevron className="shrink-0 text-slate-500 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
            </summary>
            <p className="whitespace-pre-line px-5 pb-4 text-sm leading-relaxed text-slate-600 duration-200 animate-in fade-in-0 motion-reduce:animate-none">{r}</p>
        </details>
    )
}

/** JSON-LD FAQPage des questions affichées (textes déjà traduits). */
export function FaqLd({ items }: { items: { q: string; r: string }[] }) {
    return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson([faqLd(items)]) }} />
}
