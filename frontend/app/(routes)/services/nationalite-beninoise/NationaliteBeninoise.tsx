'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { T, useTranslation } from '@/lib/translation';
import { Fleche, Chevron, Coche, Croix } from '@/components/ui/pictos';
import { titreService, typoFr } from '@/lib/titres-services';
import QuestionOuiNon from '@/components/services/QuestionOuiNon';
import type { NationaliteVipContent } from '@/lib/content/nationaliteVip';

/**
 * Page « Nationalité béninoise » : affichage (contenu de l'admin lu côté
 * serveur par page.tsx, transmis en props).
 * Passe Unslop UI du 01/12/2026, même traitement que ServiceLanding :
 * sections, ordre et textes inchangés (liste des pièces comprise, décision
 * de Kevin) ; retirés : titre en dégradé, halos, sur-titres en capitales,
 * icônes du pack refusé, fil d'Ariane en double, image flottante en boucle.
 */

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert';
const BOUTON = `inline-flex h-12 items-center gap-2 rounded-full bg-rg-vert px-6 font-semibold text-white transition-colors hover:bg-rg-vert-fonce active:bg-rg-foret ${FOCUS}`;
const BOUTON_SECOND = `inline-flex h-12 items-center rounded-full border border-slate-300 bg-white px-6 font-semibold text-rg-encre transition-colors hover:border-rg-vert active:bg-slate-50 ${FOCUS}`;

export default function NationaliteBeninoise({ contenu: c }: { contenu: NationaliteVipContent }) {
    const { t: traduire, lang } = useTranslation();
    // Typographie française (insécable avant : ; ? !) sur tout texte affiché.
    const t = (x: string) => typoFr(traduire(x));
    const reduce = useReducedMotion() ?? false;
    const apparition = (delay: number) => ({
        initial: reduce ? false : { opacity: 0, y: 16 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true },
        transition: { duration: 0.5, delay },
    });

    return (
        <div className="bg-white pb-16 font-geist text-rg-encre md:pb-0">
            {/* ═══ HERO ═══ */}
            <section className="border-b border-slate-100">
                <div className="mx-auto grid max-w-6xl items-center gap-8 px-5 pb-14 pt-10 md:px-8 md:pt-16 lg:grid-cols-[1.12fr_0.88fr]">
                    <div>
                        {c.hero_badge && <p className="mb-4 text-sm font-semibold text-rg-vert">{t(c.hero_badge)}</p>}
                        <h1 className="max-w-3xl font-display text-4xl font-semibold leading-[1.05] tracking-[-0.02em] [text-wrap:balance] md:text-[3.5rem]">
                            {lang === 'fr' ? typoFr(titreService(c.hero_title)) : t(c.hero_title)}
                        </h1>
                        <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-slate-600">{t(c.hero_subtitle)}</p>
                        <div className="mt-8 flex flex-wrap gap-3">
                            <Link href="/nationalite" className={BOUTON}>{t(c.cta1_button_text)} <Fleche /></Link>
                            <Link href="/rendez-vous?service=nationalite-beninoise" className={BOUTON_SECOND}>{t(c.cta2_button_text)}</Link>
                        </div>
                        {c.hero_chips.length > 0 && (
                            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
                                {c.hero_chips.map((label, i) => (
                                    <li key={i} className="inline-flex items-center gap-2"><Coche taille={16} className="text-rg-vert" /> {t(label)}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                    <div className="relative flex h-[280px] w-full items-center justify-center lg:h-[420px]">
                        <div className="relative h-56 w-56 md:h-72 md:w-72">
                            <Image src="/assets/icones/icone_Nationalite_Beninoise.png" alt={t('Nationalité béninoise')} fill sizes="288px" className="object-contain" priority />
                        </div>
                    </div>
                </div>
            </section>

            {/* ═══ PILIERS ═══ */}
            <section className="bg-rg-foret text-white">
                <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-5 py-10 md:grid-cols-4 md:px-8">
                    {c.piliers.map((p, i) => (
                        <div key={i} className="flex flex-col">
                            <span className="font-display text-xl font-semibold leading-tight md:text-2xl">{t(p.title)}</span>
                            <span className="mt-1 text-sm leading-snug text-white/75">{t(p.desc)}</span>
                        </div>
                    ))}
                </div>
            </section>

            {/* ═══ NOTRE ACCOMPAGNEMENT + ÉTAPES ═══ */}
            <section className="mx-auto max-w-6xl px-5 py-16 md:px-8">
                <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-14">
                    <div>
                        <h2 className="font-display text-3xl font-semibold leading-tight md:text-4xl">{t(c.accompagnement_title)}</h2>
                        <p className="mt-4 text-[17px] leading-relaxed text-slate-600">{t(c.accompagnement_text)}</p>
                    </div>
                    <ol className="space-y-3">
                        {c.etapes.map((e, i) => (
                            <motion.li key={i} {...apparition(i * 0.08)} className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-5">
                                <span className="w-8 shrink-0 font-display text-2xl font-semibold text-rg-vert">{e.num}</span>
                                <div>
                                    <h3 className="font-semibold">{t(e.title)}</h3>
                                    <p className="mt-1 text-sm leading-relaxed text-slate-600">{t(e.desc)}</p>
                                </div>
                            </motion.li>
                        ))}
                    </ol>
                </div>
            </section>

            {/* ═══ SOLO vs ACCOMPAGNÉ ═══ */}
            <section className="border-y border-slate-100 py-16">
                <div className="mx-auto max-w-6xl px-5 md:px-8">
                    <div className="mx-auto mb-10 max-w-2xl text-center">
                        <h2 className="font-display text-3xl font-semibold md:text-4xl">{t(c.contrast_title)} <span className="text-rg-vert">{t(c.contrast_title_accent)}</span></h2>
                        <p className="mt-3 text-slate-600">{t(c.contrast_intro)}</p>
                    </div>
                    <div className="mx-auto grid max-w-4xl gap-5 md:grid-cols-2">
                        <div className="rounded-3xl border border-slate-200 bg-slate-50 p-6">
                            <p className="mb-4 text-sm font-semibold text-slate-600"><T>En solo</T></p>
                            <ul className="space-y-3">
                                {c.solo.map((s, i) => (
                                    <li key={i} className="flex gap-3 text-sm text-slate-600">
                                        <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600"><Croix taille={12} /></span> {t(s)}
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div className="rounded-3xl border border-rg-vert/30 bg-white p-6">
                            <p className="mb-4 text-sm font-semibold text-rg-vert"><T>Avec Retour Gagnant</T></p>
                            <ul className="space-y-3">
                                {c.avec.map((s, i) => (
                                    <li key={i} className="flex gap-3 text-sm font-medium text-slate-700">
                                        <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rg-vert text-white"><Coche taille={12} /></span> {t(s)}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </div>
            </section>

            {/* ═══ PIÈCES À FOURNIR ═══ */}
            <section id="pieces" className="mx-auto max-w-6xl scroll-mt-16 px-5 py-16 md:px-8">
                <div className="mb-9 max-w-2xl">
                    <h2 className="font-display text-3xl font-semibold md:text-4xl">{t(c.documents_title)}</h2>
                    <p className="mt-3 text-slate-600">{t(c.documents_intro)}</p>
                </div>
                <ol className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {c.documents.map((item, i) => (
                        <motion.li key={i} {...apparition((i % 2) * 0.05)} className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                            <span className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-rg-vert/10 text-[13px] font-semibold tabular-nums text-rg-vert-fonce">{i + 1}</span>
                            <span className="text-[15px] leading-snug text-slate-700">{t(item)}</span>
                        </motion.li>
                    ))}
                </ol>
                {c.documents_note && <p className="mt-5 text-sm text-slate-600">{t(c.documents_note)}</p>}
            </section>

            {/* ═══ ÉLIGIBILITÉ + RÉASSURANCE ═══ */}
            <section id="eligibilite" className="scroll-mt-16 border-y border-slate-100 bg-slate-50 py-16">
                <div className="mx-auto grid max-w-6xl items-start gap-8 px-5 md:px-8 lg:grid-cols-2">
                    <div>
                        <h2 className="mb-2 font-display text-3xl font-semibold md:text-4xl">{t(c.elig_title)}</h2>
                        <p className="mb-6 max-w-lg text-slate-600">{t(c.elig_intro)}</p>
                        <EligibiliteCheck q1={t(c.elig_q1)} q2={t(c.elig_q2)} cta={t(c.cta1_button_text)} reduce={reduce} />
                    </div>
                    <div className="space-y-4 lg:pt-4">
                        {c.reassurance.map((r, i) => (
                            <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5">
                                <p className="font-semibold">{t(r.title)}</p>
                                <p className="mt-1 text-sm text-slate-600">{t(r.desc)}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ═══ FAQ ═══ */}
            {c.faq.length > 0 && (
                <section className="mx-auto max-w-3xl px-5 py-16 md:px-8">
                    <h2 className="mb-9 text-center font-display text-3xl font-semibold md:text-4xl"><T>Questions fréquentes</T></h2>
                    <div className="space-y-3">{c.faq.map((f, i) => <FaqItem key={i} q={t(f.q)} r={t(f.r)} reduce={reduce} />)}</div>
                </section>
            )}

            {/* ═══ DÉMARRER : 2 CTA ═══ */}
            <section id="demarrer" className="mx-auto max-w-6xl px-5 pb-4 md:px-8">
                <div className="grid gap-5 md:grid-cols-2">
                    <div className="rounded-3xl border border-rg-vert/30 bg-white p-7">
                        <h3 className="font-display text-2xl font-semibold">{t(c.cta1_title)}</h3>
                        <p className="mt-2 text-slate-600">{t(c.cta1_description)}</p>
                        <Link href="/nationalite" className={`mt-5 ${BOUTON}`}>{t(c.cta1_button_text)} <Fleche /></Link>
                    </div>
                    <div className="rounded-3xl border border-slate-200 bg-white p-7">
                        <h3 className="font-display text-2xl font-semibold">{t(c.cta2_title)}</h3>
                        <p className="mt-2 text-slate-600">{t(c.cta2_description)}</p>
                        <Link href="/rendez-vous?service=nationalite-beninoise" className={`mt-5 ${BOUTON_SECOND}`}>{t(c.cta2_button_text)}</Link>
                        {c.cta2_note && <p className="mt-3 text-[13px] text-slate-600">{t(c.cta2_note)}</p>}
                    </div>
                </div>
            </section>

            {/* ═══ CTA FINAL ═══ */}
            <section className="mx-auto max-w-6xl px-5 py-16 md:px-8">
                <div className="rounded-[2rem] bg-rg-foret p-8 text-white md:p-12">
                    <div className="max-w-2xl">
                        <h2 className="font-display text-3xl font-semibold md:text-4xl">{t(c.final_title)}</h2>
                        <p className="mt-3 text-white/85">{t(c.final_text)}</p>
                        <div className="mt-7">
                            <Link href="/nationalite" className="inline-flex h-14 items-center gap-2 rounded-full bg-white px-8 text-lg font-semibold text-rg-vert transition-colors hover:bg-rg-or hover:text-rg-encre focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or">
                                {t(c.cta1_button_text)} <Fleche />
                            </Link>
                            {c.final_note && <p className="mt-3 text-sm text-white/75">{t(c.final_note)}</p>}
                        </div>
                    </div>
                </div>
            </section>

            {/* Barre d'action fixe (mobile) */}
            <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:hidden" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold leading-tight"><T>Prêt à lancer votre demande ?</T></p>
                    <p className="truncate text-[13px] text-slate-600"><T>On monte et on transmet votre dossier.</T></p>
                </div>
                <Link href="/nationalite" className={`inline-flex h-11 shrink-0 items-center rounded-full bg-rg-vert px-5 text-sm font-semibold text-white transition-colors active:bg-rg-foret ${FOCUS}`}>
                    <T>Commencer</T>
                </Link>
            </div>
        </div>
    );
}

/* ── Mini-check éligibilité (deux questions, réponse immédiate) ── */
function EligibiliteCheck({ q1, q2, cta, reduce }: { q1: string; q2: string; cta: string; reduce: boolean }) {
    const [q, setQ] = useState<{ a: boolean | null; b: boolean | null }>({ a: null, b: null });
    const done = q.a !== null && q.b !== null;
    const eligible = q.a === true && q.b === true;
    return (
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-6">
            <h3 className="mb-1 font-semibold"><T>Vérifiez votre éligibilité</T></h3>
            <p className="mb-2 text-[13px] text-slate-600"><T>Deux questions pour une première orientation.</T></p>
            <div className="divide-y divide-slate-100">
                <QuestionOuiNon label={q1} valeur={q.a} choisir={v => setQ(s => ({ ...s, a: v }))} />
                <QuestionOuiNon label={q2} valeur={q.b} choisir={v => setQ(s => ({ ...s, b: v }))} />
            </div>
            {done && (
                <motion.div
                    initial={reduce ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    aria-live="polite"
                    className={`mt-4 rounded-2xl border p-4 ${eligible ? 'border-rg-vert/20 bg-rg-vert/5' : 'border-rg-or/50 bg-rg-or/10'}`}
                >
                    <p className="font-semibold"><T>{eligible ? 'Profil a priori éligible' : 'À étudier ensemble'}</T></p>
                    <p className="mt-1 text-sm text-slate-600"><T>{eligible ? 'Lançons votre demande pour une prise en charge rapide.' : 'Certaines situations demandent une analyse ; nos conseillers vous orientent gratuitement.'}</T></p>
                    <Link href="/nationalite" className={`mt-3 inline-flex h-11 items-center gap-2 rounded-full bg-rg-vert px-5 text-sm font-semibold text-white transition-colors hover:bg-rg-vert-fonce ${FOCUS}`}>{cta} <Fleche taille={16} /></Link>
                </motion.div>
            )}
        </div>
    );
}

/* ── FAQ (accordéon) ── */
function FaqItem({ q, r, reduce }: { q: string; r: string; reduce: boolean }) {
    const [open, setOpen] = useState(false);
    return (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(o => !o)}
                className={`flex min-h-14 w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50 active:bg-slate-100 ${FOCUS}`}
            >
                <span className="text-[15px] font-semibold">{q}</span>
                <Chevron className={`shrink-0 text-slate-500 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
                {open && (
                    <motion.div initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.2 }}>
                        <p className="whitespace-pre-line px-5 pb-4 text-sm leading-relaxed text-slate-600">{r}</p>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
