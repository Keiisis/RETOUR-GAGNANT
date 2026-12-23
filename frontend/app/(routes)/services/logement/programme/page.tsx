'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from 'framer-motion'
import Image from 'next/image'
import { Fleche, Chevron, Coche, Croix, Rotation } from '@/components/ui/pictos'
import QuestionOuiNon from '@/components/services/QuestionOuiNon'
import Gallery from '@/components/logements/Gallery'
import CountUp from '@/components/logements/CountUp'
import TransitionLink from '@/components/TransitionLink'
import type { SitePoint } from '@/components/logements/SitesMap'
import { trackEvent } from '@/lib/analytics'
import { ensureKkiapaySDK, ensureFedaPaySDK } from '@/lib/ensurePaymentSDK'
import { ouvrirKkiapay } from '@/lib/kkiapay'
import { useSuiviPaiement, TEXTES_PAIEMENT } from '@/lib/verifier-paiement'
import { useTranslation, T } from '@/lib/translation'
import { useMediaQuery } from '@/lib/hooks/useMediaQuery'

const SitesMap = dynamic(() => import('@/components/logements/SitesMap'), {
    ssr: false,
    loading: () => <div className="h-[380px] rounded-3xl bg-slate-100 animate-pulse motion-reduce:animate-none" />,
})

// Modèle 3D réaliste (WebGL) chargé en lazy, désactivé côté SSR.
const BuildingModel3D = dynamic(() => import('@/components/logements/BuildingModel3D'), {
    ssr: false,
    loading: () => (
        <div className="relative h-full min-h-[340px] w-full">
            <Image src="/images/logement-batiment-apercu.webp" alt="" fill unoptimized priority sizes="(min-width: 1024px) 465px, 100vw" className="object-contain" />
        </div>
    ),
})
// Voyage du modèle (hero → bande verte du CTA), desktop large uniquement.
const ModelJourney = dynamic(() => import('@/components/logements/ModelJourney'), { ssr: false })

interface Logement {
    id: string; programme: string; nom: string; type: string; ville: string; site: string
    surface_m2: number; chambres: number; prix_comptant: number; devise: string; mensualite: number
    duree_annees: number; formules: string[]; description: string; atouts: string[]; images: string[]
    plan_url: string | null; visite_url: string | null; disponibilite: string; lat: number | null; lng: number | null
}

interface Content {
    stats: { value: string; suffix: string; label: string }[]
    temoignages: { nom: string; ville: string; texte: string }[]
    faq: { q: string; r: string }[]
    rarete_active: boolean
    rarete_texte: string
}
const emptyContent: Content = { stats: [], temoignages: [], faq: [], rarete_active: false, rarete_texte: '' }

const money = (n: number, d = 'XOF') => `${Math.round(n).toLocaleString('fr-FR')} ${d === 'XOF' ? 'FCFA' : d}`

const CONDITIONS = [
    { t: 'Nationalité béninoise', d: 'Ouvert à la diaspora comme aux résidents.' },
    { t: 'Premier logement', d: "N'être propriétaire d'aucun immeuble bâti au Bénin (logement social)." },
    { t: 'Ressources justifiées', d: 'Le revenu du ménage est pris en compte pour la solvabilité.' },
    { t: 'Un logement par ville', d: 'Une acquisition maximum par ville du programme.' },
    { t: 'Règlement de copropriété', d: 'Adhésion obligatoire au règlement général.' },
]
const CIBLES = ["Fonctionnaires de l'État", 'Salariés du privé', 'Artisans · commerçants · agriculteurs', 'Professions libérales', 'Retraités', 'Diaspora béninoise']
const PIECES = ["Pièce d'identité / passeport en cours de validité", 'Justificatif de nationalité béninoise', 'Justificatifs de revenus (ménage)', 'Attestation de non-propriété', 'Fiche de (pré)réservation renseignée']

export default function ProgrammeLogementsPage() {
    const { t } = useTranslation()
    const [all, setAll] = useState<Logement[]>([])
    const [loading, setLoading] = useState(true)
    const [prog, setProg] = useState<'20000' | 'residences'>('20000')
    const [ville, setVille] = useState('')
    const [type, setType] = useState('')
    const [formule, setFormule] = useState('')
    const [detail, setDetail] = useState<Logement | null>(null)
    const [leadFor, setLeadFor] = useState<Logement | null | 'general'>(null)
    const [content, setContent] = useState<Content>(emptyContent)
    // >= 1280px : le modèle 3D voyage (ModelJourney) ; sinon il est embarqué
    // dans le héros. Un seul contexte WebGL à la fois.
    const [isXl, setIsXl] = useState(false)

    // Apparitions désactivées si l'utilisateur préfère moins d'animations.
    const reduce = useReducedMotion() ?? false
    // 3D sur grand écran seulement (voir la page Logement) ; aperçu fixe sur téléphone.
    const ecranLarge = useMediaQuery('(min-width: 1024px)')

    useEffect(() => {
        fetch('/api/logements').then(r => r.json()).then(j => setAll(j.logements || [])).catch(() => setAll([])).finally(() => setLoading(false))
        fetch('/api/logements/content').then(r => r.json()).then(j => setContent({ ...emptyContent, ...(j.content || {}) })).catch(() => { })
        const mq = window.matchMedia('(min-width: 1280px)')
        const u = () => setIsXl(mq.matches)
        u(); mq.addEventListener('change', u)
        return () => mq.removeEventListener('change', u)
    }, [])

    const inProg = useMemo(() => all.filter(l => l.programme === prog), [all, prog])
    const villes = useMemo(() => [...new Set(inProg.map(l => l.ville).filter(Boolean))].sort(), [inProg])
    const types = useMemo(() => [...new Set(inProg.map(l => l.type).filter(Boolean))].sort(), [inProg])
    const list = useMemo(() => inProg.filter(l =>
        (!ville || l.ville === ville) && (!type || l.type === type) && (!formule || l.formules?.includes(formule))
    ), [inProg, ville, type, formule])

    const points: SitePoint[] = useMemo(() => {
        const m = new Map<string, { lat: number; lng: number; n: number; min: number; dev: string }>()
        inProg.forEach(l => {
            if (typeof l.lat !== 'number' || typeof l.lng !== 'number') return
            const e = m.get(l.ville) || { lat: l.lat, lng: l.lng, n: 0, min: Infinity, dev: l.devise }
            e.n++; e.min = Math.min(e.min, l.prix_comptant || Infinity)
            m.set(l.ville, e)
        })
        return [...m.entries()].map(([ville, e]) => ({ ville, lat: e.lat, lng: e.lng, count: e.n, min: isFinite(e.min) ? e.min : undefined, devise: e.dev }))
    }, [inProg])

    const stats = useMemo(() => {
        const minPrix = inProg.length ? Math.min(...inProg.map(l => l.prix_comptant).filter(Boolean)) : 0
        return { total: inProg.length, villes: villes.length, min: minPrix }
    }, [inProg, villes])

    return (
        <LayoutGroup>
            <div className="bg-white text-slate-900 pb-16 md:pb-0">
                {/* Modèle 3D qui voyage du héros jusqu'au CTA final (desktop large).
                    Monté seulement à partir de 1280 px : son module précharge le modèle
                    (2,8 Mo), qui était sinon téléchargé aussi sur téléphone. */}
                {isXl && <ModelJourney />}
                {/* Bandeau rareté (éditable en admin) */}
                {content.rarete_active && content.rarete_texte && (
                    <div className="bg-rg-rouge text-white text-center text-[13px] md:text-sm font-semibold py-2.5 px-4 flex items-center justify-center gap-2">{content.rarete_texte}</div>
                )}
                {/* ═══ HERO ═══ */}
                <section className="border-b border-slate-100">
                    <div className="max-w-6xl mx-auto px-5 md:px-8 pt-10 md:pt-16 pb-14 grid lg:grid-cols-[1.12fr_0.88fr] gap-6 lg:gap-8 items-center">
                      <div>
                        <p className="mb-4 text-sm font-semibold text-rg-vert"><T>En partenariat : Programme national</T></p>
                        <h1 className="font-display text-4xl md:text-[3.5rem] font-semibold leading-[1.05] tracking-[-0.02em] max-w-3xl [text-wrap:balance]">
                            <span className="text-rg-vert"><T>Devenez propriétaire</T></span> <T>au Bénin.</T>
                        </h1>
                        <p className="mt-5 text-[17px] text-slate-600 max-w-2xl leading-relaxed">
                            <T>Logements économiques et sociaux du Programme 20 000 logements et résidences.</T> <strong className="text-slate-900"><T>Retour Gagnant ne vend pas</T></strong> <T>: nous montons votre</T> <strong className="text-rg-vert"><T>dossier viable et vite accepté</T></strong><T>, puis transmettons votre demande.</T>
                        </p>
                        <div className="mt-7 flex flex-wrap gap-3">
                            <a href="#catalogue" className={BOUTON}><T>Voir les logements</T> <Fleche /></a>
                            <a href="#eligibilite" className={BOUTON_SECOND}><T>Mon éligibilité</T></a>
                        </div>
                        {!loading && stats.total > 0 && (
                            <div className="mt-9 flex flex-wrap gap-x-8 gap-y-3">
                                <div className="flex items-baseline gap-2"><CountUp to={stats.total} className="font-display text-2xl font-semibold text-rg-vert" /><span className="text-sm text-slate-500"><T>logements</T></span></div>
                                <div className="flex items-baseline gap-2"><CountUp to={stats.villes} className="font-display text-2xl font-semibold text-rg-vert" /><span className="text-sm text-slate-500"><T>villes</T></span></div>
                                <div className="flex items-baseline gap-2"><span className="font-display text-2xl font-semibold text-rg-vert">2</span><span className="text-sm text-slate-500"><T>formules</T></span></div>
                                {stats.min > 0 && <div className="flex items-baseline gap-2"><span className="text-sm text-slate-500"><T>dès</T></span><span className="font-display text-2xl font-semibold text-slate-900"><CountUp to={stats.min} suffix=" FCFA" /></span></div>}
                            </div>
                        )}
                      </div>
                      {/* Ancre héros : le modèle 3D s'y pose au départ (voir ModelJourney) */}
                      <div id="model-hero-slot" className="relative mt-4 h-[340px] w-full lg:mt-0 lg:h-[500px]">
                        {/* < xl : modèle embarqué (monté uniquement hors xl → 1 seul contexte WebGL) */}
                        {!isXl && (ecranLarge ? <BuildingModel3D className="h-full w-full" /> : <Image src="/images/logement-batiment-apercu.webp" alt="" fill unoptimized priority sizes="(min-width: 1024px) 465px, 100vw" className="object-contain" />)}
                      </div>
                    </div>
                </section>

                {/* ═══ CHIFFRES CLÉS DU PROGRAMME (faits réels, animés) ═══ */}
                <section className="relative overflow-hidden">
                    <div className="bg-rg-foret text-white">
                        <div className="max-w-6xl mx-auto px-5 md:px-8 py-9 grid grid-cols-2 md:grid-cols-4 gap-6">
                            {[
                                { to: 20000, suffix: '', label: t('logements économiques & sociaux') },
                                { to: 14, suffix: '', label: t('villes couvertes au Bénin') },
                                { to: 25, suffix: ` ${t('ans')}`, label: t('durée max en location-accession') },
                                { to: 22.88, dec: 2, suffix: ' M', label: t('FCFA : dès la villa sociale') },
                            ].map((k, i) => (
                                <div key={i} className="flex flex-col">
                                    <span className="font-display text-3xl md:text-4xl font-semibold leading-none"><CountUp to={k.to} decimals={k.dec || 0} suffix={k.suffix} /></span>
                                    <span className="text-[13px] text-white/75 mt-1.5 leading-snug">{k.label}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                {/* ═══ BARRE PROGRAMME + FILTRES (sticky) ═══ */}
                <div className="sticky top-0 z-30 bg-white/85 backdrop-blur-xl border-y border-slate-100">
                    <div className="max-w-6xl mx-auto px-5 md:px-8 py-3 flex flex-wrap items-center gap-2">
                        {([['20000', t('Programme 20 000')], ['residences', t('Résidences')]] as const).map(([v, l]) => (
                            <button key={v} onClick={() => { setProg(v); setVille(''); setType('') }} aria-pressed={prog === v} className={`h-11 px-4 rounded-full text-sm font-semibold transition-colors ${FOCUS} ${prog === v ? 'bg-rg-vert text-white' : 'text-slate-600 hover:bg-slate-100 active:bg-slate-200'}`}>{l}</button>
                        ))}
                        <span className="w-px h-6 bg-slate-200 mx-1 hidden sm:block" />
                        <select aria-label={t('Ville')} value={ville} onChange={e => setVille(e.target.value)} className={flt}><option value="">{t('Toutes les villes')}</option>{villes.map(v => <option key={v}>{v}</option>)}</select>
                        <select aria-label={t('Type de logement')} value={type} onChange={e => setType(e.target.value)} className={flt}><option value="">{t('Tous les types')}</option>{types.map(t => <option key={t}>{t}</option>)}</select>
                        <select aria-label={t('Formule')} value={formule} onChange={e => setFormule(e.target.value)} className={flt}><option value="">{t('Toutes formules')}</option><option value="location-accession">{t('Location-accession')}</option><option value="comptant">{t('Comptant / crédit')}</option></select>
                        {(ville || type || formule) && <button onClick={() => { setVille(''); setType(''); setFormule('') }} className="min-h-11 px-2 text-sm font-semibold text-red-700 hover:underline"><T>Réinitialiser</T></button>}
                    </div>
                </div>

                {/* ═══ CATALOGUE ═══ */}
                <section id="catalogue" className="max-w-6xl mx-auto px-5 md:px-8 py-14 scroll-mt-16">
                    {loading ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="rounded-3xl border border-slate-200 overflow-hidden"><div className="aspect-[4/3] bg-slate-100 animate-pulse motion-reduce:animate-none" /><div className="p-4 space-y-2"><div className="h-4 bg-slate-100 rounded animate-pulse motion-reduce:animate-none w-3/4" /><div className="h-3 bg-slate-100 rounded animate-pulse motion-reduce:animate-none w-1/2" /><div className="h-5 bg-slate-100 rounded animate-pulse motion-reduce:animate-none w-2/5 mt-3" /></div></div>)}
                        </div>
                    ) : list.length === 0 ? (
                        <div className="text-center py-20"><p className="font-semibold text-slate-600"><T>Aucun logement pour ces critères. Le catalogue est mis à jour régulièrement.</T></p></div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                            {list.map((l, i) => (
                                <motion.button key={l.id} onClick={() => setDetail(l)}
                                    initial={reduce ? false : { opacity: 0, y: 22 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: (i % 3) * 0.05 }}
                                    className={`group text-left bg-white rounded-3xl border border-slate-200 overflow-hidden hover:border-rg-vert/40 transition-colors ${FOCUS}`}>
                                    <motion.div layoutId={`ph-${l.id}`} className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                                        {l.images?.[0]
                                            // eslint-disable-next-line @next/next/no-img-element
                                            ? <img src={l.images[0]} alt={l.nom} className="w-full h-full object-cover" onError={e => { e.currentTarget.style.display = 'none' }} />
                                            : null}
                                        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white/90 backdrop-blur text-xs font-semibold text-slate-800">{l.type}</span>
                                        {l.disponibilite !== 'disponible' && <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-rg-or text-rg-encre text-xs font-semibold">{l.disponibilite === 'bientot' ? t('Bientôt') : t('Épuisé')}</span>}
                                    </motion.div>
                                    <div className="p-4">
                                        <h3 className="font-semibold text-slate-900 truncate">{l.nom}</h3>
                                        <p className="text-[13px] text-slate-600 mt-1">{[l.ville, l.site].filter(Boolean).join(' · ')}</p>
                                        <p className="text-[13px] text-slate-600 mt-1">{l.surface_m2} m²{l.chambres > 0 && <> · {t('{n} chambres', { n: l.chambres })}</>}</p>
                                        <div className="mt-3 pt-3 border-t border-slate-100">
                                            <p className="text-lg font-semibold text-rg-vert">{money(l.prix_comptant, l.devise)}</p>
                                            {l.mensualite > 0 && <p className="text-xs text-slate-500">{t('ou {prix}/mois · {n} ans', { prix: money(l.mensualite, l.devise), n: l.duree_annees })}</p>}
                                        </div>
                                        <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-rg-vert"><T>Détails & dossier</T> <Fleche taille={16} /></span>
                                    </div>
                                </motion.button>
                            ))}
                        </div>
                    )}

                    {/* Carte + sites */}
                    {points.length > 0 && (
                        <div className="mt-14 grid lg:grid-cols-[1.4fr_1fr] gap-6 items-start">
                            <SitesMap points={points} onSelect={v => { setVille(v); document.getElementById('catalogue')?.scrollIntoView({ behavior: 'smooth' }) }} />
                            <div>
                                <h2 className="font-display text-2xl font-semibold mb-4"><T>Sites du programme</T></h2>
                                <div className="flex flex-wrap gap-2.5">
                                    {points.sort((a, b) => b.count - a.count).map(p => (
                                        <button key={p.ville} onClick={() => { setVille(p.ville); document.getElementById('catalogue')?.scrollIntoView({ behavior: 'smooth' }) }} className={`inline-flex min-h-11 items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 hover:border-rg-vert transition-colors ${FOCUS}`}>
                                            <span className="font-semibold text-slate-800">{p.ville}</span><span className="text-xs font-semibold text-white bg-rg-vert rounded-full px-2 py-0.5">{p.count}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}
                </section>

                {/* ═══ POURQUOI RGB (contraste solo vs accompagné) ═══ */}
                <section className="max-w-6xl mx-auto px-5 md:px-8 py-14">
                    <div className="text-center max-w-2xl mx-auto mb-10">
                        <h2 className="font-display text-3xl md:text-4xl font-semibold"><T>Le logement est ouvert à tous.</T> <span className="text-rg-vert"><T>L’acceptation, non.</T></span></h2>
                        <p className="mt-3 text-slate-600"><T>Un dossier incomplet ou mal monté est recalé : et la place part à un autre. C&apos;est précisément là que nous intervenons.</T></p>
                    </div>
                    <div className="grid md:grid-cols-2 gap-5 max-w-4xl mx-auto">
                        <div className="rounded-3xl border border-slate-200 bg-slate-50/60 p-6">
                            <p className="text-xs font-semibold text-slate-500 mb-4"><T>En solo</T></p>
                            <ul className="space-y-3">
                                {[t('Pièces manquantes ou non conformes = dossier recalé'), t('Allers-retours administratifs depuis l\'étranger'), t('Critères stricts mal interprétés'), t('Délais qui s\'allongent, place qui s\'envole')].map((x, i) => (
                                    <li key={i} className="flex gap-3 text-sm text-slate-600"><span className="mt-px w-5 h-5 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center shrink-0"><Croix taille={12} /></span> {x}</li>
                                ))}
                            </ul>
                        </div>
                        <div className="rounded-3xl border border-rg-vert/30 bg-white p-6">
                            <p className="text-xs font-semibold text-rg-vert mb-4"><T>Avec Retour Gagnant</T></p>
                            <ul className="space-y-3">
                                {[t('Dossier vérifié et fiabilisé, pièce par pièce'), t('Tout géré localement : zéro déplacement pour la diaspora'), t('Éligibilité confirmée avant de déposer'), t('Transmission de votre demande pour une acceptation rapide')].map((x, i) => (
                                    <li key={i} className="flex gap-3 text-sm text-slate-700 font-medium"><span className="mt-px w-5 h-5 rounded-full bg-rg-vert text-white flex items-center justify-center shrink-0"><Coche taille={12} /></span> {x}</li>
                                ))}
                            </ul>
                        </div>
                    </div>
                    <div className="grid sm:grid-cols-3 gap-4 max-w-4xl mx-auto mt-5">
                        {[[t('Éligibilité confirmée'), t('On valide votre profil avant tout dépôt.')], [t('Pièces fiabilisées'), t('Chaque document contrôlé et conforme.')], [t('Transmission assurée'), t('Nous portons votre demande au programme.')]].map(([titre, d], i) => (
                            <div key={i} className="rounded-2xl border border-slate-200 p-5 text-center">
                                <p className="font-semibold text-slate-900 text-sm">{titre}</p>
                                <p className="text-[13px] text-slate-600 mt-1">{d}</p>
                            </div>
                        ))}
                    </div>
                </section>

                {/* ═══ PREUVE (stats + témoignages, éditable en admin) ═══ */}
                {(content.stats.length > 0 || content.temoignages.length > 0) && (
                    <section className="max-w-6xl mx-auto px-5 md:px-8 py-14">
                        <div className="text-center max-w-2xl mx-auto mb-9">
                            <h2 className="font-display text-3xl md:text-4xl font-semibold"><T>Ils nous ont confié leur dossier.</T></h2>
                        </div>
                        {content.stats.length > 0 && (
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-11">
                                {content.stats.map((s, i) => (
                                    <div key={i} className="text-center">
                                        <p className="font-display text-3xl md:text-4xl font-semibold text-rg-vert">{s.value}<span className="text-2xl">{s.suffix}</span></p>
                                        <p className="text-sm text-slate-500 mt-1 leading-snug">{s.label}</p>
                                    </div>
                                ))}
                            </div>
                        )}
                        {content.temoignages.length > 0 && (
                            <div className="grid md:grid-cols-3 gap-5">
                                {content.temoignages.map((t, i) => (
                                    <motion.div key={i} initial={reduce ? false : { opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: (i % 3) * 0.06 }} className="bg-white rounded-3xl border border-slate-200 p-6">
                                        <p className="text-slate-700 leading-relaxed">« {t.texte} »</p>
                                        <p className="mt-4 text-sm font-bold text-slate-900">{t.nom}{t.ville && <span className="text-slate-500 font-normal"> · {t.ville}</span>}</p>
                                    </motion.div>
                                ))}
                            </div>
                        )}
                    </section>
                )}

                {/* ═══ CONDITIONS & ÉLIGIBILITÉ ═══ */}
                <section id="eligibilite" className="bg-slate-50 border-y border-slate-100 py-16 scroll-mt-16">
                    <div className="max-w-6xl mx-auto px-5 md:px-8">
                        <h2 className="font-display text-3xl md:text-4xl font-semibold mb-2"><T>Conditions & éligibilité</T></h2>
                        <p className="text-slate-500 mb-8 max-w-2xl"><T>Les critères officiels du programme. Notre rôle : vérifier votre profil et fiabiliser chaque pièce.</T></p>
                        <div className="grid lg:grid-cols-2 gap-8">
                            <div className="space-y-3">
                                {CONDITIONS.map((c, i) => (
                                    <div key={i} className="flex gap-3.5 bg-white rounded-2xl border border-slate-200 p-4">
                                        <div><p className="font-bold text-slate-900">{t(c.t)}</p><p className="text-sm text-slate-500 mt-0.5">{t(c.d)}</p></div>
                                    </div>
                                ))}
                                <div className="pt-2">
                                    <p className="text-sm font-semibold text-slate-600 mb-2"><T>Cibles éligibles</T></p>
                                    <div className="flex flex-wrap gap-2">{CIBLES.map(c => <span key={c} className="px-3 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-semibold text-slate-700">{t(c)}</span>)}</div>
                                </div>
                            </div>
                            <div className="space-y-4">
                                <div className="bg-white rounded-3xl border border-slate-200 p-6">
                                    <h3 className="font-semibold text-slate-900 mb-3"><T>Pièces du dossier</T></h3>
                                    <ul className="space-y-2.5">{PIECES.map((p, i) => <li key={i} className="flex gap-2.5 text-sm text-slate-600"><span className="mt-px w-5 h-5 rounded-md bg-rg-vert/10 text-rg-vert-fonce flex items-center justify-center text-xs font-semibold tabular-nums shrink-0">{i + 1}</span> {t(p)}</li>)}</ul>
                                    <p className="text-xs text-slate-500 mt-3"><T>Liste indicative : la liste officielle définitive accompagne la fiche de réservation.</T></p>
                                </div>
                                <EligibiliteCheck onLead={() => setLeadFor('general')} />
                            </div>
                        </div>
                    </div>
                </section>

                {/* ═══ FAQ (accordéon, éditable en admin) ═══ */}
                {content.faq.length > 0 && (
                    <section className="max-w-3xl mx-auto px-5 md:px-8 py-14">
                        <div className="text-center mb-9">
                            <h2 className="font-display text-3xl md:text-4xl font-semibold"><T>Questions fréquentes</T></h2>
                        </div>
                        <div className="space-y-3">{content.faq.map((f, i) => <FaqItem key={i} q={f.q} r={f.r} reduce={reduce} />)}</div>
                        <div className="text-center mt-8">
                            <button type="button" onClick={() => setLeadFor('general')} className={BOUTON}><T>Une autre question ? Parlons de votre dossier</T> <Fleche /></button>
                        </div>
                    </section>
                )}

                {/* ═══ CTA final ═══ */}
                <section className="max-w-6xl mx-auto px-5 md:px-8 py-16">
                    <div className="rounded-[2rem] bg-rg-foret text-white p-8 md:p-12 relative overflow-hidden">
                        {/* Ancre d'arrivée : le modèle 3D vient se déposer ici (desktop large) */}
                        <div id="model-cta-slot" aria-hidden="true" className="hidden xl:block absolute right-8 top-1/2 h-[420px] w-[380px] -translate-y-1/2 pointer-events-none" />
                        <div className="relative max-w-2xl">
                            <h2 className="font-display text-3xl md:text-4xl font-semibold"><T>Un dossier recalé, c&apos;est une place perdue.</T></h2>
                            <p className="mt-3 text-white/85"><T>Les critères sont stricts et les places limitées. Nous fiabilisons chaque pièce et transmettons votre demande : pour qu&apos;elle passe du premier coup.</T></p>
                            <div className="mt-7">
                                <button type="button" onClick={() => setLeadFor('general')} className="inline-flex h-14 items-center gap-2 px-8 rounded-full bg-white text-rg-vert font-semibold hover:bg-rg-or hover:text-rg-encre transition-colors text-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or"><T>Composer mon dossier</T> <Fleche /></button>
                                <p className="mt-3 text-white/75 text-sm"><T>Sans engagement, réponse sous 48 h : nous transmettons pour vous.</T></p>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Barre CTA sticky (mobile) : toujours visible, conversion */}
                <div className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-white/95 backdrop-blur border-t border-slate-200 px-4 py-3 flex items-center gap-3" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 leading-tight truncate"><T>Prêt à devenir propriétaire ?</T></p>
                        <p className="text-[13px] text-slate-600 truncate"><T>On monte et on transmet votre dossier.</T></p>
                    </div>
                    <button type="button" onClick={() => setLeadFor('general')} className={`shrink-0 inline-flex h-11 items-center px-5 rounded-full bg-rg-vert text-white font-semibold text-sm transition-colors active:bg-rg-foret ${FOCUS}`}><T>Composer</T></button>
                </div>

                <AnimatePresence>{detail && <DetailModal l={detail} onClose={() => setDetail(null)} onLead={() => { setLeadFor(detail); setDetail(null) }} />}</AnimatePresence>
                <AnimatePresence>{leadFor && <LeadModal logement={leadFor === 'general' ? null : leadFor} onClose={() => setLeadFor(null)} />}</AnimatePresence>
            </div>
        </LayoutGroup>
    )
}

const flt = 'h-11 bg-slate-50 border border-slate-200 rounded-xl px-3.5 text-sm text-slate-800 font-semibold focus:outline-none focus:border-rg-vert focus-visible:ring-2 focus-visible:ring-rg-vert/30'
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
const BOUTON = `inline-flex h-12 items-center gap-2 rounded-full bg-rg-vert px-6 font-semibold text-white transition-colors hover:bg-rg-vert-fonce active:bg-rg-foret ${FOCUS}`
const BOUTON_SECOND = `inline-flex h-12 items-center rounded-full border border-slate-300 bg-white px-6 font-semibold text-rg-encre transition-colors hover:border-rg-vert active:bg-slate-50 ${FOCUS}`

/* ── Détail (morph layoutId + galerie Embla) ── */
function DetailModal({ l, onClose, onLead }: { l: Logement; onClose: () => void; onLead: () => void }) {
    const { t } = useTranslation()
    return (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md" onClick={onClose}>
            <motion.div role="dialog" aria-modal="true" aria-label={l.nom} initial={{ y: 24 }} animate={{ y: 0 }} exit={{ y: 24, opacity: 0 }} className="w-full max-w-3xl max-h-[93vh] overflow-y-auto bg-white rounded-[1.8rem] shadow-2xl" onClick={e => e.stopPropagation()}>
                <motion.div layoutId={`ph-${l.id}`} className="relative aspect-[16/10] bg-slate-100">
                    <Gallery images={l.images || []} alt={l.nom} />
                    <button type="button" aria-label={t('Fermer')} onClick={onClose} className={`absolute top-3 right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-slate-700 hover:bg-white ${FOCUS}`}><Croix /></button>
                </motion.div>
                <div className="p-6 md:p-7">
                    <div className="flex items-center gap-2 mb-1.5"><span className="px-2 py-0.5 rounded-full bg-rg-vert/10 text-rg-vert-fonce text-xs font-semibold">{l.type}</span><span className="text-[13px] text-slate-600">{[l.ville, l.site].filter(Boolean).join(' · ')}</span></div>
                    <h3 className="font-display text-2xl md:text-3xl font-semibold text-slate-900">{l.nom}</h3>
                    <div className="flex flex-wrap gap-4 text-sm text-slate-600 mt-2.5">
                        <span>{l.surface_m2} m²</span>
                        {l.chambres > 0 && <span>{t('{n} chambres', { n: l.chambres })}</span>}
                    </div>
                    {l.description && <p className="text-slate-600 mt-4 leading-relaxed">{l.description}</p>}
                    {l.atouts?.length > 0 && <div className="flex flex-wrap gap-2 mt-4">{l.atouts.map((a, i) => <span key={i} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rg-vert/10 text-rg-vert-fonce text-xs font-semibold"><Coche taille={12} /> {a}</span>)}</div>}
                    <div className="grid grid-cols-2 gap-3 mt-6">
                        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4"><p className="text-xs font-bold text-slate-500"><T>Comptant / crédit</T></p><p className="text-xl font-semibold text-slate-900 mt-0.5">{money(l.prix_comptant, l.devise)}</p></div>
                        {l.mensualite > 0 && <div className="rounded-2xl bg-rg-vert/10 border border-rg-vert/20 p-4"><p className="text-xs font-bold text-rg-vert"><T>Location-accession</T></p><p className="text-xl font-semibold text-rg-vert mt-0.5">{money(l.mensualite, l.devise)}<span className="text-xs font-bold">{t('/mois')}</span></p><p className="text-xs text-slate-500">{t('sur {n} ans', { n: l.duree_annees })}</p></div>}
                    </div>
                    <div className="flex flex-wrap gap-3 mt-6">
                        <button type="button" onClick={onLead} className={`flex-1 min-w-[190px] justify-center ${BOUTON}`}><T>Composer mon dossier</T> <Fleche /></button>
                        {l.visite_url && <a href={l.visite_url} target="_blank" rel="noreferrer" className="px-5 py-3.5 rounded-full bg-white border border-slate-200 hover:border-slate-300 text-slate-700 font-bold inline-flex items-center gap-2"><T>Visite</T> <Fleche taille={14} className="-rotate-45" /></a>}
                        {l.plan_url && <a href={l.plan_url} target="_blank" rel="noreferrer" className="px-5 py-3.5 rounded-full bg-white border border-slate-200 hover:border-slate-300 text-slate-700 font-bold inline-flex items-center gap-2"><T>Plan</T> <Fleche taille={14} className="-rotate-45" /></a>}
                    </div>
                </div>
            </motion.div>
        </motion.div>
    )
}

/* ── Vérification d'éligibilité (outil réel, pas un gadget) ── */
function EligibiliteCheck({ onLead }: { onLead: () => void }) {
    const { t } = useTranslation()
    const [q, setQ] = useState<{ nat: boolean | null; prop: boolean | null }>({ nat: null, prop: null })
    const done = q.nat !== null && q.prop !== null
    const eligible = q.nat === true && q.prop === false
    return (
        <div className="bg-white rounded-3xl border border-slate-200 p-6">
            <h3 className="font-semibold text-slate-900 mb-1"><T>Vérifiez votre éligibilité</T></h3>
            <p className="text-[13px] text-slate-600 mb-2"><T>Deux questions pour une première orientation.</T></p>
            <div className="divide-y divide-slate-100">
                <QuestionOuiNon label={t('Êtes-vous de nationalité béninoise ?')} valeur={q.nat} choisir={v => setQ(s => ({ ...s, nat: v }))} />
                <QuestionOuiNon label={t('Possédez-vous déjà un bien bâti au Bénin ?')} valeur={q.prop} choisir={v => setQ(s => ({ ...s, prop: v }))} />
            </div>
            {done && (
                <motion.div aria-live="polite" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`mt-4 rounded-2xl p-4 border ${eligible ? 'bg-rg-vert/5 border-rg-vert/20' : 'bg-rg-or/10 border-rg-or/50'}`}>
                    <p className="font-semibold text-slate-900">{eligible ? t('Profil a priori éligible') : t('À étudier ensemble')}</p>
                    <p className="text-sm text-slate-600 mt-1">{eligible ? t('Composons votre dossier pour une acceptation rapide.') : t('Certaines conditions demandent une analyse ; nos conseillers vous orientent.')}</p>
                    <button type="button" onClick={onLead} className={`mt-3 inline-flex h-11 items-center gap-2 px-5 rounded-full bg-rg-vert hover:bg-rg-vert-fonce text-white text-sm font-semibold transition-colors ${FOCUS}`}><T>Être accompagné</T> <Fleche taille={16} /></button>
                </motion.div>
            )}
        </div>
    )
}

/* ── Lead ── */
function LeadModal({ logement, onClose }: { logement: Logement | null; onClose: () => void }) {
    const { t } = useTranslation()
    const [f, setF] = useState({ prenom: '', nom: '', email: '', telephone: '', pays_residence: '', diaspora: false, formule_souhaitee: '', message: '' })
    const [sending, setSending] = useState(false)
    const [done, setDone] = useState(false)
    /* Frais de constitution de dossier : la rémunération de RGB (nous ne vendons
       pas le bien). Montant piloté depuis l'admin, jamais codé en dur :
       undefined = en cours de lecture, null = tarif pas encore saisi. */
    const [fee, setFee] = useState<{ amount: number; currency: string } | null | undefined>(undefined)
    useEffect(() => {
        fetch('/api/logements/dossier-fee')
            .then(r => r.json())
            .then(j => setFee(typeof j?.amount === 'number' && j.amount > 0 ? { amount: j.amount, currency: j.currency || 'EUR' } : null))
            .catch(() => setFee(null))
    }, [])
    const feeSymbol = fee?.currency === 'EUR' ? '€' : fee?.currency === 'USD' ? '$' : fee?.currency === 'GBP' ? '£' : 'FCFA'
    /* Étape de paiement des frais de dossier : le prospect est d'abord
       enregistré (rien n'est perdu si le client abandonne), puis il règle. */
    const [leadId, setLeadId] = useState<string | null>(null)
    const [payStep, setPayStep] = useState(false)
    const [payError, setPayError] = useState('')
    const [paying, setPaying] = useState(false)
    const [paySettings, setPaySettings] = useState<Record<string, string>>({})
    const { suivi, verifier, garder } = useSuiviPaiement('logement', issue => {
        if (issue === 'confirme') setDone(true)
        else setPayError(t(TEXTES_PAIEMENT.refuse))
    })
    const commandeRef = useRef<{ methode: string; order_id: string; amount_xof: number } | null>(null)

    useEffect(() => {
        fetch('/api/settings/payment').then(r => r.json()).then(setPaySettings).catch(() => { })
    }, [])

    /* Cette page ne charge pas les SDK de paiement (contrairement à la boutique) :
       on les charge à l'ouverture de l'étape de règlement, sinon openKkiapayWidget
       n'existe pas et le bouton reste sans effet. */
    useEffect(() => {
        if (!payStep) return
        ensureKkiapaySDK().catch(() => { })
        ensureFedaPaySDK().catch(() => { })
    }, [payStep])

    const feeXof = !fee ? 0 : fee.currency === 'EUR' ? Math.round(fee.amount * 655.957) : Math.round(fee.amount)

    const submit = async () => {
        if (!f.nom.trim() || (!f.email.trim() && !f.telephone.trim())) { alert(t('Nom + email ou téléphone requis.')); return }
        setSending(true)
        try {
            const res = await fetch('/api/logements/lead', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...f, logement_id: logement?.id || null, logement_nom: logement?.nom || null, programme: logement?.programme || null }),
            })
            const j = await res.json().catch(() => ({}))
            if (!res.ok || !j.success) throw new Error(j.error || t('Envoi impossible.'))
            setLeadId(j.lead_id || null)
            trackEvent('logement_lead', { programme: logement?.programme || 'general', logement: logement?.nom || null })
            setPayStep(true) // on enchaîne sur le règlement des frais de dossier
        } catch (e) { alert(e instanceof Error ? e.message : t('Erreur.')) } finally { setSending(false) }
    }

    /* Commande créée AVANT le paiement, au tarif serveur : page fermée juste après le
       débit, le webhook la solde et ouvre le dossier. Un nouvel essai la réutilise. */
    const commander = async (methode: 'kkiapay' | 'fedapay') => {
        if (commandeRef.current?.methode === methode) return commandeRef.current
        try {
            const res = await fetch('/api/logements/dossier-fee/checkout', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nom: f.nom, prenom: f.prenom, email: f.email, telephone: f.telephone,
                    formule: f.formule_souhaitee, lead_id: leadId, payment_method: methode,
                    notes: logement ? `Bien visé : ${logement.nom}.` : '',
                }),
            })
            const j = await res.json().catch(() => ({}))
            if (!res.ok || !j.order_id) throw new Error(j.error || t('Paiement indisponible pour le moment. Réessayez dans un instant.'))
            return (commandeRef.current = { methode, order_id: String(j.order_id), amount_xof: Number(j.amount_xof) })
        } catch (e) {
            setPayError(e instanceof Error ? e.message : t('Erreur.')); setPaying(false)
            return null
        }
    }

    /* Confirmation SERVEUR : c'est elle qui vérifie le paiement auprès de la
       passerelle et ouvre le dossier. Le client ne décide de rien. */
    const confirmServeur = async (methode: string, order_id: string, txId: string) => {
        await verifier({ order_id, transaction_id: txId, payment_method: methode }, txId || order_id.slice(0, 8).toUpperCase())
        setPaying(false)
    }

    const payerKkiapay = async () => {
        setPaying(true); setPayError('')
        const c = await commander('kkiapay')
        if (!c) return
        const ouvert = ouvrirKkiapay({
            amount: c.amount_xof, position: 'center',
            key: paySettings.kkiapay_sandbox === 'true'
                ? (paySettings.kkiapay_sandbox_public_key || paySettings.kkiapay_public_key)
                : paySettings.kkiapay_public_key,
            sandbox: paySettings.kkiapay_sandbox === 'true',
            data: JSON.stringify({ order_id: c.order_id }),
        }, {
            onTransaction: tx => { void confirmServeur('kkiapay', c.order_id, tx) },
            onIncertain: () => { garder({ order_id: c.order_id }, c.order_id.slice(0, 8).toUpperCase()); setPaying(false) },
            onEchec: () => { setPayError(t('Le paiement a échoué ou a été refusé. Essayez le Mobile Money ou un autre moyen.')); setPaying(false) },
            onAnnule: () => { setPayError(t('Paiement annulé. Rien n’a été débité.')); setPaying(false) },
        })
        if (!ouvert) {
            setPaying(false)
            setPayError(t("Le module de paiement n'est pas encore chargé. Patientez quelques secondes puis réessayez."))
        }
    }

    const payerFedapay = async () => {
        const w = window as unknown as { FedaPay?: { init: (s: string, c: Record<string, unknown>) => void } }
        if (!w.FedaPay) { setPayError(t("FedaPay n'est pas disponible.")); return }
        setPaying(true); setPayError('')
        const c = await commander('fedapay')
        if (!c) return
        try {
            w.FedaPay.init('#fedapay-logement-btn', {
                public_key: paySettings.fedapay_public_key,
                environment: paySettings.fedapay_sandbox === 'true' ? 'sandbox' : 'live',
                transaction: { amount: c.amount_xof, description: `Frais de dossier logement${logement ? ` : ${logement.nom}` : ''}` },
                onComplete: (resp: Record<string, unknown>) => {
                    const tx = resp.transaction as Record<string, unknown> | undefined
                    if (resp.reason === 'APPROVED' || tx?.status === 'approved') {
                        void confirmServeur('fedapay', c.order_id, String(tx?.id || resp.id || ''))
                    } else { setPaying(false); setPayError(t('Paiement non approuvé.')) }
                },
            })
        } catch { setPaying(false); setPayError(t("Impossible d'initialiser FedaPay.")) }
    }

    const payerZeyow = () => {
        const url = paySettings.zeyow_redirect_url
        if (!url) { setPayError(t("Zeyow n'est pas configuré.")); return }
        window.location.href = `${url}?amount=${feeXof}&context=logement-dossier&lead=${leadId || ''}`
    }

    const passerelles = [
        { id: 'kkiapay', nom: 'Kkiapay', sous: t('Mobile Money / Carte'), pret: paySettings.kkiapay_enabled === 'true' && !!paySettings.kkiapay_public_key, action: payerKkiapay },
        { id: 'fedapay', nom: 'FedaPay', sous: t('Mobile Money / Carte'), pret: paySettings.fedapay_enabled === 'true' && !!paySettings.fedapay_public_key, action: payerFedapay },
        { id: 'zeyow', nom: 'Zeyow', sous: t('Carte virtuelle'), pret: paySettings.zeyow_enabled === 'true' && !!paySettings.zeyow_redirect_url, action: payerZeyow },
    ].filter(p => p.pret)
    const inp = 'w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-rg-vert focus:ring-2 focus:ring-rg-vert/15'
    return (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md" onClick={onClose}>
            <motion.div role="dialog" aria-modal="true" aria-label={t('Composer mon dossier')} initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }} className="w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
                <div className="h-1 flex"><span className="flex-[46] bg-rg-vert" /><span className="flex-[27] bg-rg-or" /><span className="flex-[27] bg-rg-rouge" /></div>
                {done ? (
                    <div className="p-10 text-center">
                        <div className="w-14 h-14 rounded-2xl bg-rg-vert/10 flex items-center justify-center mx-auto mb-4"><Coche taille={28} className="text-rg-vert" /></div>
                        <h3 className="text-lg font-semibold text-slate-900"><T>Dossier ouvert.</T></h3>
                        <p className="text-sm text-slate-500 mt-1">
                            <T>Vos frais de constitution de dossier sont réglés. Notre équipe monte votre dossier et le transmet à notre partenaire agréé, puis vous recontacte.</T>
                        </p>
                        <button type="button" onClick={onClose} className={`mt-5 inline-flex h-11 items-center px-5 rounded-full bg-rg-vert text-white font-semibold ${FOCUS}`}><T>Fermer</T></button>
                    </div>
                ) : payStep || suivi ? (
                    /* ── Règlement des frais de dossier ── */
                    <>
                        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
                            <div>
                                <h3 className="font-semibold text-slate-900"><T>Frais de constitution de dossier</T></h3>
                                {fee && <p className="text-xs text-slate-500"><T>Votre demande est enregistrée. Dernière étape.</T></p>}
                            </div>
                            <button type="button" aria-label={t('Fermer')} onClick={onClose} className={`flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 ${FOCUS}`}><Croix /></button>
                        </div>
                        <div className="p-6 space-y-4">
                            {fee && <div className="rounded-2xl bg-rg-vert p-5 text-white border-t-4 border-rg-or">
                                <p className="text-xs font-semibold text-white/85"><T>Montant à régler</T></p>
                                <p className="text-3xl font-semibold mt-0.5">{fee.amount} {feeSymbol}</p>
                                <p className="text-xs text-white/85">{t('Soit environ {montant} FCFA', { montant: feeXof.toLocaleString('fr-FR') })}</p>
                                <p className="text-xs text-white/90 mt-2">
                                    <T>Nous montons votre dossier complet et le transmettons à notre partenaire agréé. Le prix du logement se règle ensuite directement auprès de lui.</T>
                                </p>
                            </div>}

                            {payError && (
                                <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{payError}</p>
                            )}

                            {suivi ? (
                                /* Paiement lancé, pas (encore) rattaché : aucun bouton de paiement */
                                <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                                    <p className="font-semibold">{t(TEXTES_PAIEMENT[suivi.issue].titre)}</p>
                                    <p className="mt-1">{t(TEXTES_PAIEMENT[suivi.issue].texte)}</p>
                                    {suivi.ref && <p className="mt-2"><T>Référence :</T> <strong className="break-all">{suivi.ref}</strong></p>}
                                </div>
                            ) : !fee ? (
                                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                                    <T>Tarif pas encore disponible. Votre demande est bien enregistrée : notre équipe vous recontacte.</T>
                                </p>
                            ) : passerelles.length === 0 ? (
                                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                                    <T>Aucun moyen de paiement n&apos;est actif pour le moment. Notre équipe vous recontacte : votre demande est bien enregistrée.</T>
                                </p>
                            ) : (
                                <div className="grid gap-2">
                                    {passerelles.map(p => (
                                        <button
                                            key={p.id}
                                            id={p.id === 'fedapay' ? 'fedapay-logement-btn' : undefined}
                                            onClick={p.action}
                                            disabled={paying}
                                            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition-colors hover:border-rg-vert disabled:opacity-60"
                                        >
                                            <span>
                                                <span className="block text-sm font-semibold text-slate-900">{p.nom}</span>
                                                <span className="block text-xs text-slate-500">{p.sous}</span>
                                            </span>
                                            {paying ? <Rotation className="text-rg-vert" /> : <Fleche taille={16} className="text-rg-vert" />}
                                        </button>
                                    ))}
                                </div>
                            )}
                            {fee && <p className="text-center text-xs text-slate-500">
                                <T>Paiement sécurisé. Le règlement est vérifié auprès de la passerelle avant l&apos;ouverture du dossier.</T>
                            </p>}
                        </div>
                    </>
                ) : (
                    <>
                        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
                            <div><h3 className="font-semibold text-slate-900"><T>Composer mon dossier</T></h3>{logement && <p className="text-xs text-slate-500">{logement.nom}</p>}</div>
                            <button type="button" aria-label={t('Fermer')} onClick={onClose} className={`flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 ${FOCUS}`}><Croix /></button>
                        </div>
                        <div className="p-6 space-y-3">
                            <div className="grid grid-cols-2 gap-3">
                                <input aria-label={t('Prénom')} value={f.prenom} onChange={e => setF({ ...f, prenom: e.target.value })} placeholder={t('Prénom')} className={inp} />
                                <input aria-label={t('Nom *')} value={f.nom} onChange={e => setF({ ...f, nom: e.target.value })} placeholder={t('Nom *')} className={inp} />
                            </div>
                            <input type="email" aria-label={t('Email')} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder={t('Email')} className={inp} />
                            <input type="tel" aria-label={t('Téléphone / WhatsApp')} value={f.telephone} onChange={e => setF({ ...f, telephone: e.target.value })} placeholder={t('Téléphone / WhatsApp')} className={inp} />
                            <input aria-label={t('Pays de résidence')} value={f.pays_residence} onChange={e => setF({ ...f, pays_residence: e.target.value })} placeholder={t('Pays de résidence')} className={inp} />
                            <select aria-label={t('Formule souhaitée')} value={f.formule_souhaitee} onChange={e => setF({ ...f, formule_souhaitee: e.target.value })} className={inp}><option value="">{t('Formule souhaitée')}</option><option value="Location-accession">{t('Location-accession')}</option><option value="Comptant / crédit">{t('Comptant / crédit')}</option></select>
                            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={f.diaspora} onChange={e => setF({ ...f, diaspora: e.target.checked })} className="w-4 h-4 accent-rg-vert" /> <T>Je fais partie de la diaspora</T></label>
                            <textarea aria-label={t('Message (optionnel)')} rows={2} value={f.message} onChange={e => setF({ ...f, message: e.target.value })} placeholder={t('Message (optionnel)')} className={inp + ' resize-none'} />
                            {/* Ce que RGB facture réellement : la constitution du dossier. */}
                            <div className="rounded-xl border border-rg-vert/25 bg-rg-vert/5 p-3.5">
                                <p className="text-xs font-semibold text-rg-vert-fonce"><T>Frais de constitution de dossier</T></p>
                                {fee === null
                                    ? <p className="text-sm font-semibold text-slate-900 mt-0.5"><T>Tarif pas encore disponible. Notre équipe vous recontacte.</T></p>
                                    : <p className="text-xl font-semibold text-slate-900 mt-0.5">{fee ? `${fee.amount} ${feeSymbol}` : '…'}</p>}
                                <p className="text-xs text-slate-600 mt-1">
                                    <T>Nous montons votre dossier complet et le transmettons à notre partenaire agréé. Le prix du logement se règle ensuite directement auprès de lui, jamais sur ce site.</T>
                                </p>
                            </div>
                        </div>
                        <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
                            <button type="button" onClick={onClose} className={`h-11 px-4 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 ${FOCUS}`}><T>Annuler</T></button>
                            <button type="button" onClick={submit} disabled={sending} className={`h-11 px-5 rounded-xl bg-rg-vert hover:bg-rg-vert-fonce text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-60 ${FOCUS}`}><T>Envoyer</T> {sending ? <Rotation /> : <Fleche taille={16} />}</button>
                        </div>
                    </>
                )}
            </motion.div>
        </motion.div>
    )
}

/* ── FAQ (accordéon) ── */
function FaqItem({ q, r, reduce }: { q: string; r: string; reduce: boolean }) {
    const [open, setOpen] = useState(false)
    return (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className={`w-full min-h-14 flex items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50 active:bg-slate-100 ${FOCUS}`}>
                <span className="font-semibold text-slate-900 text-[15px]">{q}</span>
                <Chevron className={`shrink-0 text-slate-500 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
                {open && (
                    <motion.div initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.2 }}>
                        <p className="px-5 pb-4 text-slate-600 leading-relaxed text-sm whitespace-pre-line">{r}</p>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
