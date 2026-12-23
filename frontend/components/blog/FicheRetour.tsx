'use client'

import { motion } from 'framer-motion'
import { useTranslation } from '@/lib/translation'
import { typoFr } from '@/lib/titres-services'
import type { LigneFiche } from '@/lib/blog-fiche'

/** Fiche du retour : encadré déclaré dans l'article par un bloc `:::fiche` (lib/blog-fiche.ts). */
export default function FicheRetour({ lignes, className = '' }: { lignes: LigneFiche[]; className?: string }) {
    const { t: traduire } = useTranslation()
    const t = (x: string) => typoFr(traduire(x))

    return (
        <aside className={`rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-rg-encre/10 lg:p-8 ${className}`}>
            <h2 className="border-b border-slate-200 pb-4 font-display text-2xl font-semibold leading-tight tracking-[-0.02em]">{t('Fiche du retour')}</h2>
            <dl>
                {lignes.map((l, i) => (
                    <motion.div
                        key={`${l.cle}-${i}`}
                        initial={{ opacity: 0, y: 12 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.5, delay: i * 0.1, ease: [0.16, 1, 0.3, 1] }}
                        className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-3 border-b border-slate-200 py-3 last:border-b-0"
                    >
                        <dt className="text-[15px] text-rg-ardoise">{t(l.cle)}</dt>
                        <dd className="text-[15px] font-semibold leading-snug">{t(l.valeur)}</dd>
                    </motion.div>
                ))}
            </dl>
        </aside>
    )
}
