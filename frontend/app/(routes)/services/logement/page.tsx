'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import dynamic from 'next/dynamic'
import { motion, useReducedMotion } from 'framer-motion'
import TransitionLink from '@/components/TransitionLink'
import { useTranslation, T } from '@/lib/translation'
import { useMediaQuery } from '@/lib/hooks/useMediaQuery'

// Modèle 3D réaliste (WebGL) chargé en lazy, désactivé côté SSR. Pendant le
// chargement : aperçu fixe du même bâtiment (23 Ko) au lieu d'un bloc gris.
const BuildingModel3D = dynamic(() => import('@/components/logements/BuildingModel3D'), {
    ssr: false,
    loading: () => (
        <div className="relative mt-4 h-[340px] w-full lg:mt-0 lg:h-[460px]">
            <Image src="/images/logement-batiment-apercu.webp" alt="" fill unoptimized priority sizes="(min-width: 1024px) 465px, 100vw" className="object-contain" />
        </div>
    ),
})
import { Fleche, Coche } from '@/components/ui/pictos'

interface Logement { id: string; nom: string; type: string; ville: string; site: string; surface_m2: number; prix_comptant: number; devise: string; mensualite: number; images: string[] }
const money = (n: number, d = 'XOF') => `${Math.round(n).toLocaleString('fr-FR')} ${d === 'XOF' ? 'FCFA' : d}`

const ETAPES = [
    { t: 'Éligibilité', d: 'Nous vérifions votre profil (nationalité, non-propriété, revenus, diaspora).' },
    { t: 'Constitution du dossier', d: 'Nous réunissons et fiabilisons chaque pièce pour un dossier viable.' },
    { t: 'Transmission', d: 'Nous transmettons votre demande au programme pour une acceptation rapide.' },
]

export default function LogementTremplin() {
    const { t } = useTranslation()
    const reduce = useReducedMotion() ?? false
    // 3D (≈ 3,6 Mo, calcul WebGL lourd) sur grand écran seulement ; sur téléphone,
    // aperçu fixe du même bâtiment (23 Ko) : chargement et défilement fluides.
    const ecranLarge = useMediaQuery('(min-width: 1024px)')
    const [featured, setFeatured] = useState<Logement[]>([])
    useEffect(() => { fetch('/api/logements').then(r => r.json()).then(j => setFeatured((j.logements || []).slice(0, 3))).catch(() => { }) }, [])

    return (
        <div className="bg-white text-slate-900">
            {/* HERO */}
            <section className="border-b border-slate-100">
                <div className="max-w-6xl mx-auto px-5 md:px-8 pt-10 md:pt-16 pb-16 grid lg:grid-cols-[1.12fr_0.88fr] gap-6 lg:gap-8 items-center">
                  <div>
                    {/* 01/12/2026 : H1 sur la recherche « logement au Bénin depuis l'étranger » ;
                        plus de texte en dégradé ni de sur-titre en capitales (audit). */}
                    <h1 className="font-display text-4xl md:text-[3.5rem] font-semibold leading-[1.05] [text-wrap:balance] tracking-[-0.02em] max-w-3xl">
                        <T>Votre</T> <span className="text-rg-vert"><T>logement au Bénin</T></span> <T>depuis l&apos;étranger, un dossier bien monté.</T>
                    </h1>
                    <p className="mt-5 text-base md:text-lg text-slate-600 max-w-2xl leading-relaxed">
                        <T>Accédez aux logements économiques et sociaux du</T> <strong className="text-slate-900"><T>Programme national</T></strong>. <T>Retour Gagnant ne vend pas les logements : nous</T> <strong className="text-rg-vert"><T>composons votre dossier</T></strong> <T>pour qu&apos;il soit viable et rapidement accepté.</T>
                    </p>
                    <div className="mt-7 flex flex-wrap gap-3">
                        <TransitionLink href="/services/logement/programme" className="inline-flex h-12 items-center gap-2 px-6 rounded-full bg-rg-vert hover:bg-rg-vert-fonce active:bg-rg-foret text-white font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert"><T>Découvrir les logements</T> <Fleche /></TransitionLink>
                        <TransitionLink href="/services/logement/programme#eligibilite" className="inline-flex h-12 items-center px-6 rounded-full bg-white border border-slate-300 hover:border-rg-vert active:bg-slate-50 text-rg-encre font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert"><T>Vérifier mon éligibilité</T></TransitionLink>
                    </div>
                  </div>
                  {/* Élément 3D : tour transportée d'une page à l'autre (View Transitions) + scroll (GSAP) */}
                  {ecranLarge
                    ? <BuildingModel3D className="mt-4 h-[340px] w-full lg:mt-0 lg:h-[460px]" />
                    : <div className="relative mt-4 h-[340px] w-full lg:mt-0 lg:h-[460px]"><Image src="/images/logement-batiment-apercu.webp" alt="" fill unoptimized priority sizes="(min-width: 1024px) 465px, 100vw" className="object-contain" /></div>}
                </div>
            </section>

            {/* NOTRE RÔLE */}
            <section className="max-w-6xl mx-auto px-5 md:px-8 py-14">
                <h2 className="sr-only"><T>Notre rôle</T></h2>
                <div className="grid md:grid-cols-3 gap-5">
                    {ETAPES.map((e, i) => (
                        <motion.div key={i} initial={reduce ? false : { opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.08 }}
                            className="bg-white rounded-3xl border border-slate-200 p-6">
                            <div className="font-display text-2xl font-semibold text-rg-vert tabular-nums">{i + 1}</div>
                            <h3 className="font-semibold text-slate-900 mt-3">{t(e.t)}</h3>
                            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{t(e.d)}</p>
                        </motion.div>
                    ))}
                </div>
            </section>

            {/* TEASER CATALOGUE */}
            {featured.length > 0 && (
                <section className="bg-slate-50 border-y border-slate-100 py-14">
                    <div className="max-w-6xl mx-auto px-5 md:px-8">
                        <div className="flex items-end justify-between gap-4 mb-7">
                            <div><h2 className="font-display text-3xl font-semibold"><T>Aperçu du catalogue</T></h2><p className="text-slate-600 mt-1"><T>Programme 20 000 logements · résidences</T></p></div>
                            <Link href="/services/logement/programme" className="hidden sm:inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-rg-vert hover:text-rg-vert-fonce transition-colors"><T>Tout voir</T> <Fleche taille={16} /></Link>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                            {featured.map((l, i) => (
                                <motion.div key={l.id} initial={reduce ? false : { opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.06 }}>
                                    <Link href="/services/logement/programme" className="group block bg-white rounded-3xl border border-slate-200 overflow-hidden hover:border-rg-vert/40 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert">
                                        <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                                            {l.images?.[0]
                                                // eslint-disable-next-line @next/next/no-img-element
                                                ? <img src={l.images[0]} alt={l.nom} className="w-full h-full object-cover" onError={e => { e.currentTarget.style.display = 'none' }} />
                                                : null}
                                            <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white/90 text-xs font-semibold text-slate-800">{l.type}</span>
                                        </div>
                                        <div className="p-4">
                                            <h3 className="font-semibold text-slate-900 truncate">{l.nom}</h3>
                                            <p className="text-[13px] text-slate-600 mt-1">{[l.ville, l.site].filter(Boolean).join(' · ')} · {l.surface_m2} m²</p>
                                            <p className="text-rg-vert font-semibold tabular-nums mt-2">{money(l.prix_comptant, l.devise)}{l.mensualite ? ` · ${money(l.mensualite, l.devise)}${t('/mois')}` : ''}</p>
                                        </div>
                                    </Link>
                                </motion.div>
                            ))}
                        </div>
                        <div className="mt-7 text-center sm:hidden"><Link href="/services/logement/programme" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-rg-vert"><T>Tout voir</T> <Fleche taille={16} /></Link></div>
                    </div>
                </section>
            )}

            {/* POURQUOI RGB + CTA */}
            <section className="max-w-6xl mx-auto px-5 md:px-8 py-16">
                <div className="rounded-[2rem] bg-rg-foret text-white p-8 md:p-12">
                    <div>
                        <h2 className="font-display text-3xl md:text-4xl font-semibold max-w-2xl"><T>Un dossier viable, c&apos;est une acceptation rapide.</T></h2>
                        <p className="mt-3 text-white/85 max-w-xl"><T>Les critères sont stricts (nationalité, non-propriété, revenus, pièces d&apos;état civil). Notre métier : rendre votre dossier impeccable et le transmettre.</T></p>
                        <div className="mt-6 grid sm:grid-cols-3 gap-3 max-w-2xl">
                            {['Éligibilité vérifiée', 'Pièces fiabilisées', 'Transmission au programme'].map(x => <div key={x} className="flex items-center gap-2 text-sm font-semibold"><Coche taille={16} className="text-rg-or" /> {t(x)}</div>)}
                        </div>
                        <Link href="/services/logement/programme" className="mt-8 inline-flex h-14 items-center gap-2 px-8 rounded-full bg-white text-rg-vert font-semibold hover:bg-rg-or hover:text-rg-encre transition-colors text-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or"><T>Composer mon dossier</T> <Fleche /></Link>
                        <p className="mt-3 text-white/75 text-sm"><T>Sans engagement, réponse sous 48 h : nous transmettons pour vous.</T></p>
                    </div>
                </div>
            </section>
        </div>
    )
}
