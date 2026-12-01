'use client'

// ══════════════════════════════════════════════════════════════
// Langues & Racines : choix Présentiel / Visio → prise de rendez-vous.
// Pas de prix affiché (sur devis) : chaque option mène au formulaire RDV
// avec le service pré-sélectionné. La demande alimente automatiquement
// l'Agenda agent (rdv_requests) + email équipe + notification in-app.
// ══════════════════════════════════════════════════════════════

import Link from 'next/link'
import { motion } from 'framer-motion'
import { Fleche } from '@/components/ui/pictos';
import { useTranslation, T } from '@/lib/translation'

const OPTIONS = [
    {
        slug: 'langues-racines-presentiel',
        title: 'En Présentiel',
        text: 'Cours en immersion au Bénin, au contact direct des locuteurs natifs, de la rue et du marché : la langue vivante, dans son décor.',
    },
    {
        slug: 'langues-racines-visio',
        title: 'En Visio',
        text: 'Depuis chez vous, où que vous soyez dans le monde : des séances régulières en visioconférence avec votre professeur natif.',
    },
]

export default function LanguesRacinesChoice() {
    const { t } = useTranslation()
    return (
        <div className="space-y-5">
            <div className="flex items-center gap-3">
                <div>
                    <p className="font-semibold text-rg-encre"><T>Choisissez votre format</T></p>
                    <p className="text-xs text-gray-500"><T>Le premier rendez-vous est gratuit : nous définissons ensemble votre parcours et votre devis.</T></p>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {OPTIONS.map((o, i) => {
                    return (
                        <motion.div key={o.slug}
                            initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }} transition={{ delay: i * 0.08, duration: 0.5 }}>
                            <Link href={`/rendez-vous?service=${o.slug}`}
                                className="group block h-full rounded-3xl border-2 border-gray-100 bg-white p-6 hover:border-sky-500/50 transition-colors">
                                <p className="font-semibold text-rg-encre">{t(o.title)}</p>
                                <p className="text-[13px] text-gray-500 leading-relaxed mt-2 mb-5">{t(o.text)}</p>
                                <span className="inline-flex items-center gap-2 text-sm font-semibold text-sky-700">
                                    <T>Prendre Rendez-vous</T>
                                    <Fleche taille={15} className="group-hover:translate-x-1 transition-transform motion-reduce:transition-none motion-reduce:group-hover:translate-x-0" />
                                </span>
                            </Link>
                        </motion.div>
                    )
                })}
            </div>
        </div>
    )
}
