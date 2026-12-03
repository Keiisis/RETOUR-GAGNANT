'use client'

// Page /nationalite : maquette B « Le dossier », retenue par Kevin le 01/12/2026,
// avec ses changements : photo de la Porte du Non-Retour en tête, « Qui peut
// demander » avant les pièces, pièces à cocher qui démarrent à zéro (mémorisées
// dans le navigateur), délai lu dans le réglage processing_time, aucune carte
// dans un cadre vert. Contenus (titres, étapes, FAQ, pièces) lus dans la base
// CÔTÉ SERVEUR par page.tsx (03/12/2026) : tout est dans le HTML dès le premier
// affichage, plus d'écran « Chargement ».

import Image from 'next/image'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { useTranslation } from '@/lib/translation'
import { titreService, typoFr } from '@/lib/titres-services'
import { Chevron, Coche, Fleche } from '@/components/ui/pictos'
import DossierPieces, { type Piece } from '@/components/nationalite/DossierPieces'

export interface FaqNationalite { id: string; question_fr: string; answer_fr: string }

// Pièces affichées si la base n'en a aucune : liste actuelle du site, laissée telle quelle (Kevin, 01/12/2026).
const PIECES_PAR_DEFAUT: Piece[] = [
    { id: '1', label_fr: 'Pièce d\'identité', description_fr: 'Passeport ou CNI en cours de validité' },
    { id: '2', label_fr: 'Justificatif de domicile', description_fr: 'Certificat de résidence ou facture' },
    { id: '3', label_fr: 'Preuve de profession', description_fr: 'Certificat de travail ou bulletins' },
    { id: '4', label_fr: 'Preuve d\'afro-descendance', description_fr: 'Actes, tests génétiques, archives' },
    { id: '5', label_fr: 'Casier judiciaire', description_fr: 'Moins de 3 mois' },
]

const CRITERES = [
    'Personne âgée de 18 ans ou plus',
    'Ascendant d\'Afrique subsaharienne déporté (traite négrière)',
    'Filiation directe établie avec un Afro-descendant reconnu',
]

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
const BOUTON = 'inline-flex h-[52px] items-center justify-center gap-3 rounded-full bg-rg-vert px-6 text-[17px] font-semibold text-white transition-colors hover:bg-rg-vert-fonce active:bg-rg-foret'
const LIEN = `inline-flex min-h-11 items-center font-semibold text-rg-vert-fonce underline decoration-1 underline-offset-[0.2em] hover:text-rg-foret ${FOCUS}`
const CADRE = 'mx-auto w-full max-w-[1440px] px-5 md:px-10 xl:px-16'
const H2 = 'font-display text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] [text-wrap:balance] lg:text-[44px]'

export default function Nationalite({ content, faqs, docs }: { content: Record<string, string>; faqs: FaqNationalite[]; docs: Piece[] }) {
    const { t: traduire, lang } = useTranslation()
    const t = (x: string, vars?: Record<string, string | number>) => typoFr(traduire(x, vars))
    // Titres saisis dans l'admin : casse de phrase en français.
    const titre = (x: string) => (lang === 'fr' ? typoFr(titreService(x)) : t(x))
    const reduire = useReducedMotion() ?? false
    const apparition = {
        initial: reduire ? false : { opacity: 0, y: 24 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, margin: '-80px' },
        transition: { duration: 0.7, ease: [0.16, 1, 0.3, 1] as const },
    }

    const pieces = docs.length > 0 ? docs : PIECES_PAR_DEFAUT
    const etapes = [
        { titre: content.step_1_title || 'Inscription et dépôt', desc: content.step_1_desc || 'Remplissez le formulaire et soumettez vos documents.' },
        { titre: content.step_2_title || 'Examen du dossier', desc: content.step_2_desc || 'Vérification de l\'authenticité de vos documents.' },
        { titre: content.step_3_title || 'Décision', desc: content.step_3_desc || 'Réception de votre attestation d\'éligibilité.' },
    ]
    // Coût (décision de Kevin, 03/12/2026) : deux faits distincts. Les frais de la
    // plateforme officielle se règlent dans le contenu (réglage platform_fee).
    const faits = [
        { libelle: 'Accompagnement Retour Gagnant', valeur: 'gratuit' },
        { libelle: 'Frais de la plateforme officielle', valeur: content.platform_fee },
        { libelle: 'Délai indiqué', valeur: content.processing_time },
        { libelle: 'Cadre légal', valeur: 'Loi n° 2024-31' },
    ].filter(f => f.valeur)

    return (
        <div className="bg-white font-geist text-rg-encre">
            {/* ═══ EN-TÊTE : texte + photo de la Porte du Non-Retour ═══ */}
            <section className={`${CADRE} grid items-center gap-10 pb-16 pt-10 lg:grid-cols-2 lg:gap-16 lg:pb-24 lg:pt-16`} aria-labelledby="t-nat">
                <div>
                    <h1 id="t-nat" className="max-w-[16ch] font-display text-[38px] font-semibold leading-[1.04] tracking-[-0.02em] [text-wrap:balance] md:text-5xl xl:text-[56px]">
                        {content.hero_title ? titre(content.hero_title) : t('Préparez votre dossier de nationalité béninoise')}
                    </h1>
                    <p className="mt-6 max-w-[36rem] text-[17px] leading-relaxed text-rg-ardoise md:text-[19px]">
                        {t(content.hero_description || 'La loi n° 2024-31 ouvre la reconnaissance de la nationalité béninoise aux Afro-descendants. Notre accompagnement est gratuit : cochez ce que vous avez déjà, vous saurez quoi préparer.')}
                    </p>

                    <dl className="mt-8 grid max-w-[36rem] border-t border-slate-200 sm:grid-cols-2 sm:gap-x-4 sm:border-t-0">
                        {faits.map(f => (
                            <div key={f.libelle} className="flex items-baseline justify-between gap-4 border-b border-slate-200 py-3 sm:block sm:border-b-0 sm:border-t sm:pr-4">
                                <dt className="text-base text-rg-ardoise">{t(f.libelle)}</dt>
                                <dd className="font-display text-xl font-semibold sm:mt-1">{t(f.valeur)}</dd>
                            </div>
                        ))}
                    </dl>

                    <div className="mt-8 flex flex-col items-start gap-1">
                        <Link href="/nationalite/formulaire" className={`${BOUTON} w-full sm:w-auto ${FOCUS}`}>
                            {t('Commencer ma demande')} <Fleche />
                        </Link>
                        <Link href="/rendez-vous?sujet=nationalite" className={LIEN}>
                            {t('Un doute ? Réservez l’appel gratuit de 15 min')}
                        </Link>
                    </div>
                    <p className="mt-2 text-base text-rg-ardoise">{t('Retour Gagnant Bénin ne reçoit aucune somme pour ce service.')}</p>
                </div>

                <figure className="relative -mx-5 aspect-[3/2] overflow-hidden sm:mx-0 sm:rounded-3xl lg:aspect-[4/3]">
                    <motion.div className="absolute inset-0" initial={reduire ? false : { scale: 1.06 }} animate={{ scale: 1 }} transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}>
                        <Image
                            src="/images/depliant/porte-non-retour.jpg"
                            alt={t('La Porte du Non-Retour, sur la plage de Ouidah')}
                            fill
                            priority
                            sizes="(min-width: 1440px) 656px, (min-width: 1024px) 45vw, 100vw"
                            className="object-cover"
                        />
                    </motion.div>
                </figure>
            </section>

            {/* ═══ QUI PEUT DEMANDER + LES TROIS ÉTAPES (avant la liste des pièces) ═══ */}
            <section className={`${CADRE} grid gap-14 border-t border-slate-200 pt-16 lg:grid-cols-2 lg:gap-16 lg:pt-24`}>
                <motion.div {...apparition}>
                    <h2 id="t-qui" className={H2}>{content.eligibility_title ? titre(content.eligibility_title) : t('Qui peut demander')}</h2>
                    <p className="mt-4 max-w-[36rem] text-lg leading-relaxed text-rg-ardoise">
                        {t(content.eligibility_desc || 'Toute personne âgée de 18 ans révolus ayant un ascendant d\'Afrique subsaharienne déporté dans le cadre de la traite négrière.')}
                    </p>
                    <ul className="mt-6" aria-labelledby="t-qui">
                        {CRITERES.map(c => (
                            <li key={c} className="flex gap-3 border-t border-slate-200 py-4 text-lg">
                                <Coche className="mt-1 shrink-0 text-rg-vert-fonce" /> <span>{t(c)}</span>
                            </li>
                        ))}
                    </ul>
                    <Link href="/nationalite/afro-descendants" className={`${LIEN} mt-2`}>
                        {t('Le guide complet : loi 2024-31, pièces, frais et délais')}
                    </Link>
                </motion.div>
                <motion.div {...apparition} transition={{ ...apparition.transition, delay: reduire ? 0 : 0.1 }}>
                    <h2 id="t-etapes" className={H2}>{t('Les trois étapes')}</h2>
                    <ol className="mt-6" aria-labelledby="t-etapes">
                        {etapes.map((e, i) => (
                            <li key={i} className="grid grid-cols-[48px_minmax(0,1fr)] border-t border-slate-200 py-4">
                                <span className="font-display text-[28px] font-semibold leading-[1.1] text-rg-vert-fonce tabular-nums" aria-hidden>{i + 1}</span>
                                <div>
                                    <h3 className="text-lg font-semibold leading-snug">{t(e.titre)}</h3>
                                    <p className="mt-1 text-base text-rg-ardoise">{t(e.desc)}</p>
                                </div>
                            </li>
                        ))}
                    </ol>
                </motion.div>
            </section>

            {/* ═══ VOTRE DOSSIER : pièces à cocher ═══ */}
            <section id="dossier" className={`${CADRE} scroll-mt-24 pt-20 lg:pt-36`} aria-labelledby="t-dossier">
                <DossierPieces pieces={pieces} />
            </section>

            {/* ═══ QUESTIONS FRÉQUENTES : <details>, réponses dans le HTML ═══ */}
            {faqs.length > 0 && (
                <section className={`${CADRE} grid gap-8 pt-20 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16 lg:pt-36`} aria-labelledby="t-faq">
                    <div>
                        <h2 id="t-faq" className={H2}>{t('Questions fréquentes')}</h2>
                        <p className="mt-4 text-base text-rg-ardoise">{t('{n} questions pour tout comprendre.', { n: faqs.length })}</p>
                    </div>
                    <div>
                        {faqs.map(faq => (
                            <details key={faq.id} className="group border-b border-slate-200 first:border-t">
                                <summary className={`flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-left [&::-webkit-details-marker]:hidden ${FOCUS}`}>
                                    <h3 className="text-[17px] font-semibold leading-snug transition-colors group-hover:text-rg-vert-fonce">{t(faq.question_fr)}</h3>
                                    <Chevron className="shrink-0 text-rg-ardoise transition-transform duration-300 group-open:rotate-180 motion-reduce:transition-none" />
                                </summary>
                                <div className="whitespace-pre-line pb-6 text-base leading-relaxed text-rg-ardoise duration-300 animate-in fade-in-0 slide-in-from-top-1 motion-reduce:animate-none lg:pr-16">
                                    {t(faq.answer_fr)}
                                </div>
                            </details>
                        ))}
                    </div>
                </section>
            )}

            {/* ═══ APPEL FINAL : aplat forêt ═══ */}
            <section className="mt-20 bg-rg-foret text-white lg:mt-36">
                <div className={`${CADRE} flex flex-wrap items-center justify-between gap-10 py-16 lg:py-24`}>
                    <div>
                        <h2 className="max-w-[18ch] font-display text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] [text-wrap:balance] lg:text-5xl">
                            {content.cta_title ? titre(content.cta_title) : t('Votre dossier, monté et transmis avec vous')}
                        </h2>
                        <p className="mt-3 max-w-[36rem] text-lg text-white/80">
                            {t(content.cta_desc || 'Notre accompagnement est gratuit. Notre équipe vous suit à chaque étape.')}
                        </p>
                    </div>
                    <Link href="/nationalite/formulaire" className={`${BOUTON} w-full sm:w-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or`}>
                        {t('Commencer ma demande')} <Fleche />
                    </Link>
                </div>
            </section>
        </div>
    )
}
