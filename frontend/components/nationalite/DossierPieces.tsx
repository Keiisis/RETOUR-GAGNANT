'use client'

import { useSyncExternalStore } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { useTranslation } from '@/lib/translation'
import { typoFr } from '@/lib/titres-services'
import { Coche } from '@/components/ui/pictos'
import { basculer, CLE_PIECES, piecesPretes } from './pieces'

export interface Piece { id: string; label_fr: string; description_fr: string }

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'

// Mémoire du navigateur lue comme une source externe : le serveur et la première
// passe du navigateur rendent « rien de coché » (pas d'écart d'hydratation, la
// page est rendue côté serveur depuis le 03/12/2026), puis la mémoire s'applique.
const EVENEMENT = 'rg-pieces'
let repli: string | null = null // stockage indisponible (navigation privée stricte) : la liste vit le temps de la visite
function lireMemoire(): string | null {
    try { return window.localStorage.getItem(CLE_PIECES) } catch { return repli }
}
function ecrireMemoire(valeur: string) {
    try { window.localStorage.setItem(CLE_PIECES, valeur) } catch { repli = valeur }
    window.dispatchEvent(new Event(EVENEMENT))
}
function abonner(rappel: () => void) {
    window.addEventListener('storage', rappel)
    window.addEventListener(EVENEMENT, rappel)
    return () => {
        window.removeEventListener('storage', rappel)
        window.removeEventListener(EVENEMENT, rappel)
    }
}

/**
 * « Votre dossier » (maquette B de /nationalite) : les pièces à joindre, à cocher.
 * Rien n'est coché d'avance ; ce que le visiteur coche reste dans son navigateur.
 */
export default function DossierPieces({ pieces }: { pieces: Piece[] }) {
    const { t: traduire } = useTranslation()
    const t = (x: string, vars?: Record<string, string | number>) => typoFr(traduire(x, vars))
    const ids = pieces.map(p => p.id)
    const total = ids.length
    const memoire = useSyncExternalStore(abonner, lireMemoire, () => null)
    const pretes = piecesPretes(memoire, ids)
    const n = pretes.length
    const reste = total - n

    const cocher = (id: string) => ecrireMemoire(JSON.stringify(basculer(pretes, id, ids)))

    const message = n === 0
        ? t('Cochez les pièces que vous avez déjà.')
        : reste === 0
            ? t('Votre dossier est complet : vous pouvez le déposer.')
            : reste === 1
                ? t('Il vous reste 1 pièce à réunir avant le dépôt.')
                : t('Il vous reste {n} pièces à réunir avant le dépôt.', { n: reste })

    return (
        <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
            <div className="lg:sticky lg:top-28 lg:self-start">
                <h2 id="t-dossier" className="font-display text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] lg:text-[44px]">{t('Votre dossier')}</h2>
                <p className="mt-3 text-lg text-rg-ardoise">{t('Les {n} pièces à joindre à la demande', { n: total })}</p>

                <p className="mt-8 flex items-end gap-3">
                    <span className="inline-flex overflow-hidden font-display text-6xl font-semibold leading-none tabular-nums">
                        <motion.span key={n} initial={{ y: '60%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }} className="inline-block">{n}</motion.span>
                        <span>/{total}</span>
                    </span>
                    <span className="pb-1 text-base text-rg-ardoise">{t('pièces prêtes')}</span>
                </p>
                <div className="mt-5 h-0.5 overflow-hidden bg-slate-200" aria-hidden>
                    <span
                        className="block h-full origin-left bg-rg-vert transition-transform duration-500 ease-out motion-reduce:transition-none"
                        style={{ transform: `scaleX(${total ? n / total : 0})` }}
                    />
                </div>
                <p className="mt-3 text-base font-semibold" aria-live="polite">{message}</p>
                <p className="mt-2 text-base text-rg-ardoise">
                    {t('Une pièce vous pose question ?')}{' '}
                    <Link href="/rendez-vous?sujet=nationalite" className={`font-semibold text-rg-vert-fonce underline decoration-1 underline-offset-[0.2em] hover:text-rg-foret ${FOCUS}`}>
                        {t('Réservez un appel gratuit de 15 minutes')}
                    </Link>
                </p>
            </div>

            <ul className="divide-y divide-slate-200 border-y border-slate-200" aria-labelledby="t-dossier">
                {pieces.map(p => {
                    const coche = pretes.includes(p.id)
                    return (
                        <li key={p.id}>
                            <label className="grid cursor-pointer grid-cols-[28px_minmax(0,1fr)] gap-4 py-5">
                                <span className="relative mt-0.5 h-7 w-7">
                                    <input
                                        type="checkbox"
                                        checked={coche}
                                        onChange={() => cocher(p.id)}
                                        className={`peer h-7 w-7 cursor-pointer appearance-none rounded-lg border-[1.75px] border-slate-300 bg-white transition-colors checked:border-rg-vert checked:bg-rg-vert hover:border-rg-ardoise checked:hover:border-rg-vert ${FOCUS}`}
                                    />
                                    <Coche className="pointer-events-none absolute left-[5px] top-[5px] scale-50 text-white opacity-0 transition-[opacity,transform] duration-300 peer-checked:scale-100 peer-checked:opacity-100 motion-reduce:scale-100 motion-reduce:transition-none" />
                                </span>
                                <span>
                                    <span className="block text-lg font-semibold leading-snug">{t(p.label_fr)}</span>
                                    {p.description_fr && <span className="mt-1 block text-base text-rg-ardoise">{t(p.description_fr)}</span>}
                                </span>
                            </label>
                        </li>
                    )
                })}
            </ul>
        </div>
    )
}
