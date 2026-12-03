'use client'

// ══════════════════════════════════════════════════════════════
//  Fiche d'un appartement en panneau latéral (Séjours & navettes).
//  Tiroir à droite sur ordinateur, feuille du bas sur téléphone (que l'on
//  peut descendre par sa poignée). Galerie glissable, plein écran ;
//  équipements en pictos au trait ; places restantes nuit par nuit.
//  Dialogue modal : focus piégé, Échap ferme, le focus revient au bouton
//  qui l'a ouvert.
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as KE } from 'react'
import Image from 'next/image'
import { motion, useDragControls, useReducedMotion } from 'framer-motion'
import { useTranslation } from '@/lib/translation'
import { Agrandir, Bain, Chevron, Coche, Croix, Horloge, Lit, Personnes, Plan, Repere } from '@/components/ui/pictos'
import { BOUTON, EASE, FOCUS, pictoEquipement, useDates } from './elements'
import GaleriePleinEcran from './GaleriePleinEcran'
import { accord, type CarteLogement } from './outils-sejours'

const requete = '(max-width: 1023px)'
const abonner = (rappel: () => void) => {
    const mq = window.matchMedia(requete)
    mq.addEventListener('change', rappel)
    return () => mq.removeEventListener('change', rappel)
}
/** Téléphone et tablette : la fiche devient une feuille du bas. */
export const useEstMobile = () => useSyncExternalStore(abonner, () => window.matchMedia(requete).matches, () => false)

/** Chambres, salles de bain, surface : seulement ce qui est saisi dans l'admin. */
export function useCaracteristiques() {
    const { t } = useTranslation()
    return (l: Pick<CarteLogement, 'chambres' | 'salles_de_bain' | 'surface_m2'>) => {
        const r: { cle: string; texte: string; Picto: typeof Lit }[] = []
        if (l.chambres != null && l.chambres > 0) r.push({ cle: 'ch', Picto: Lit, texte: l.chambres === 1 ? t('1 chambre') : t('{n} chambres', { n: l.chambres }) })
        if (l.salles_de_bain != null && l.salles_de_bain > 0) r.push({ cle: 'sdb', Picto: Bain, texte: l.salles_de_bain === 1 ? t('1 salle de bain') : t('{n} salles de bain', { n: l.salles_de_bain }) })
        if (l.surface_m2 != null && l.surface_m2 > 0) r.push({ cle: 'm2', Picto: Plan, texte: `${new Intl.NumberFormat('fr-FR').format(l.surface_m2)} m²` })
        return r
    }
}

interface Props {
    carte: CarteLogement
    nuits: string[]
    voyageurs: number
    choisi: boolean
    peutChoisir: boolean
    recommande: boolean
    m: (n: number) => string
    onChoisir: () => void
    onFermer: () => void
    /** À la journée : `nuits` porte alors les journées choisies. */
    journee?: boolean
}

export default function FicheLogement({ carte: l, nuits, voyageurs, choisi, peutChoisir, recommande, m, onChoisir, onFermer, journee = false }: Props) {
    const { t } = useTranslation()
    const d = useDates()
    const mobile = useEstMobile()
    const reduit = useReducedMotion()
    const glisser = useDragControls()
    const caracteristiques = useCaracteristiques()(l)
    const panneau = useRef<HTMLDivElement>(null)
    const fermer = useRef<HTMLButtonElement>(null)
    const bande = useRef<HTMLDivElement>(null)
    const [photo, setPhoto] = useState(0)
    const [plein, setPlein] = useState<number | null>(null)
    const photos = l.photos ?? []

    // Plein écran (GaleriePleinEcran) : à la fermeture, focus rendu au bouton qui l'a ouvert.
    const ouvertSur = useRef<number | null>(null)
    const boutonPlein = useRef<HTMLButtonElement>(null)
    useEffect(() => {
        if (plein === null && ouvertSur.current !== null) boutonPlein.current?.focus()
        ouvertSur.current = plein
    }, [plein])

    // Ouverture : focus sur « Fermer », page figée ; fermeture : focus rendu.
    useEffect(() => {
        const avant = document.activeElement as HTMLElement | null
        const html = document.documentElement
        const debord = html.style.overflow
        html.style.overflow = 'hidden'
        fermer.current?.focus()
        return () => {
            html.style.overflow = debord
            avant?.focus?.()
        }
    }, [])

    const pieger = (e: KE) => {
        // Plein écran ouvert : il gère lui-même Échap, Tab et les flèches.
        if (plein !== null) return
        if (e.key === 'Escape') {
            e.stopPropagation()
            onFermer()
            return
        }
        const zone = panneau.current
        if (e.key !== 'Tab' || !zone) return
        const f = [...zone.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(x => x.offsetParent !== null)
        if (!f.length) return
        const [premier, dernier] = [f[0], f[f.length - 1]]
        if (e.shiftKey && document.activeElement === premier) { e.preventDefault(); dernier.focus() }
        else if (!e.shiftKey && document.activeElement === dernier) { e.preventDefault(); premier.focus() }
    }

    const allerPhoto = (i: number) => {
        const n = Math.max(0, Math.min(photos.length - 1, i))
        bande.current?.children[n]?.scrollIntoView({ behavior: reduit ? 'auto' : 'smooth', inline: 'start', block: 'nearest' })
        setPhoto(n)
    }

    const minNuit = nuits.length ? Math.min(...nuits.map(n => l.restant_par_nuit?.[n] ?? 0)) : 0
    const itineraire = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${l.site}, Bénin`)}`
    const titreId = `fiche-${l.id}`
    const transition = reduit ? { duration: 0 } : { duration: 0.38, ease: EASE }

    return (
        <div className="fixed inset-0 z-[70]" onKeyDown={pieger}>
            <motion.div className="absolute inset-0 bg-rg-encre/45" onClick={onFermer} aria-hidden
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />
            <motion.div
                ref={panneau}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titreId}
                initial={mobile ? { y: '100%' } : { x: '100%' }}
                animate={mobile ? { y: 0 } : { x: 0 }}
                exit={mobile ? { y: '100%' } : { x: '100%' }}
                transition={transition}
                drag={mobile ? 'y' : false}
                dragControls={glisser}
                dragListener={false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.6 }}
                onDragEnd={(_, info) => { if (info.offset.y > 120 || info.velocity.y > 600) onFermer() }}
                className="absolute inset-x-0 bottom-0 flex max-h-[90dvh] flex-col rounded-t-3xl bg-white shadow-[0_-12px_40px] shadow-rg-encre/20 lg:inset-y-0 lg:left-auto lg:right-0 lg:max-h-none lg:w-[520px] lg:rounded-none lg:rounded-l-3xl lg:shadow-[-12px_0_40px]"
            >
                {/* Poignée (téléphone) et en-tête */}
                <div className="shrink-0 px-5 pb-3 pt-2 lg:px-8 lg:pt-6">
                    <div onPointerDown={e => glisser.start(e)} className="mx-auto mb-2 flex h-6 w-24 cursor-grab touch-none items-center justify-center lg:hidden" aria-hidden>
                        <span className="h-1.5 w-10 rounded-full bg-rg-encre/20" />
                    </div>
                    <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                            <h2 id={titreId} className="text-balance text-[24px] font-semibold leading-tight tracking-[-0.01em] text-rg-encre">{l.type}</h2>
                            <p className="mt-1 text-[16px] text-rg-ardoise">{l.site}</p>
                        </div>
                        <button ref={fermer} type="button" onClick={onFermer} aria-label={t('Fermer la fiche')}
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-rg-encre/15 text-rg-encre transition-colors hover:bg-rg-encre/[0.06] ${FOCUS}`}><Croix taille={18} /></button>
                    </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 lg:px-8" data-lenis-prevent>
                    {/* Galerie */}
                    {photos.length > 0 ? (
                        <div className="relative">
                            {/* Bande défilante atteignable au clavier (flèches gauche et droite une fois le focus dessus). */}
                            <div ref={bande} tabIndex={0} className={`flex snap-x snap-mandatory gap-2 overflow-x-auto rounded-2xl [scrollbar-width:none] ${FOCUS}`}
                                onScroll={e => { const el = e.currentTarget; setPhoto(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))) }}
                                aria-label={t('Photos de l’appartement, à faire défiler')} role="group">
                                {photos.map((src, i) => (
                                    <div key={src + i} className="relative aspect-[4/3] w-full shrink-0 snap-start overflow-hidden rounded-2xl bg-rg-encre/[0.04]">
                                        <Image src={src} alt={t('{type}, photo {n} sur {total}', { type: l.type, n: i + 1, total: photos.length })} fill unoptimized sizes="(min-width: 1024px) 456px, 100vw" className="object-cover outline outline-1 -outline-offset-1 outline-rg-encre/10" />
                                    </div>
                                ))}
                            </div>
                            <div className="mt-3 flex items-center justify-between gap-3">
                                <span className="text-[14px] tabular-nums text-rg-encre/65" aria-live="polite">{photos.length > 1 ? `${photo + 1} / ${photos.length}` : ''}</span>
                                <div className="flex gap-2">
                                    {photos.length > 1 && (
                                        <>
                                            <button type="button" onClick={() => allerPhoto(photo - 1)} disabled={photo === 0} aria-label={t('Photo précédente')} className={`flex h-11 w-11 items-center justify-center rounded-full border border-rg-encre/15 disabled:opacity-35 ${FOCUS}`}><Chevron taille={16} className="rotate-90" /></button>
                                            <button type="button" onClick={() => allerPhoto(photo + 1)} disabled={photo === photos.length - 1} aria-label={t('Photo suivante')} className={`flex h-11 w-11 items-center justify-center rounded-full border border-rg-encre/15 disabled:opacity-35 ${FOCUS}`}><Chevron taille={16} className="-rotate-90" /></button>
                                        </>
                                    )}
                                    <button ref={boutonPlein} type="button" onClick={() => setPlein(photo)} className={`flex min-h-11 items-center gap-2 rounded-full border border-rg-encre/15 px-4 text-[15px] font-medium text-rg-encre ${FOCUS}`}><Agrandir taille={16} />{t('Plein écran')}</button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="flex aspect-[16/9] flex-col items-center justify-center gap-2 rounded-2xl bg-rg-encre/[0.04] text-rg-ardoise">
                            <Lit taille={24} />
                            <span className="text-[15px]">{t('Photos à venir')}</span>
                        </div>
                    )}

                    {recommande && (
                        <p className="mt-5 flex items-center gap-2 text-[15px] font-semibold text-rg-vert-fonce"><Coche taille={16} />{t('Le meilleur choix pour votre groupe')}</p>
                    )}

                    {/* L'essentiel */}
                    <ul className="mt-5 grid gap-3 text-[16px] text-rg-encre">
                        <li className="flex items-center gap-3"><Personnes className="text-rg-ardoise" />{accord(t, l.capacite_personnes, 'Jusqu’à 1 personne par appartement', 'Jusqu’à {n} personnes par appartement')}</li>
                        {caracteristiques.map(c => <li key={c.cle} className="flex items-center gap-3"><c.Picto className="text-rg-ardoise" />{c.texte}</li>)}
                        <li className="flex items-center gap-3"><Repere className="text-rg-ardoise" />{l.site}</li>
                        {l.temps_trajet && <li className="flex items-center gap-3"><Horloge className="text-rg-ardoise" />{l.temps_trajet}</li>}
                        {l.journee_possible && Number(l.prix_journee) > 0 && (
                            <li className="flex items-center gap-3"><Horloge className="text-rg-ardoise" />
                                {l.heures_journee ? t('À la journée aussi : {h}', { h: l.heures_journee }) : t('À la journée aussi')}
                            </li>
                        )}
                        {Number(l.nuits_min) > 1 && <li className="flex items-center gap-3"><Lit className="text-rg-ardoise" />{t('Séjour de {n} nuits minimum', { n: Number(l.nuits_min) })}</li>}
                    </ul>
                    <a href={itineraire} target="_blank" rel="noopener noreferrer" className={`mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg text-[15px] font-semibold text-rg-vert-fonce underline underline-offset-4 ${FOCUS}`}>
                        <Repere taille={16} />{t('Voir l’itinéraire')}<span className="sr-only"> ({t('Google Maps, nouvel onglet')})</span>
                    </a>

                    {l.description && <p className="mt-5 text-pretty text-[16px] leading-relaxed text-rg-ardoise">{l.description}</p>}

                    {l.equipements?.length > 0 && (
                        <section className="mt-7" aria-labelledby={`${titreId}-eq`}>
                            <h3 id={`${titreId}-eq`} className="text-[17px] font-semibold text-rg-encre">{t('Équipements')}</h3>
                            <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                                {l.equipements.map(e => {
                                    const P = pictoEquipement(e)
                                    return <li key={e} className="flex items-center gap-3 text-[16px] text-rg-encre"><P className="shrink-0 text-rg-ardoise" />{e}</li>
                                })}
                            </ul>
                        </section>
                    )}

                    {nuits.length > 0 && (
                        <section className="mt-7" aria-labelledby={`${titreId}-nuits`}>
                            <h3 id={`${titreId}-nuits`} className="text-[17px] font-semibold text-rg-encre">{journee ? t('Places restantes, jour par jour') : t('Places restantes, nuit par nuit')}</h3>
                            <p className="mt-1 text-[15px] text-rg-ardoise">{l.unites === 1 ? t('Il faut 1 appartement pour votre groupe.') : t('Il faut {n} appartements pour votre groupe.', { n: l.unites })}</p>
                            <ul className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-7">
                                {nuits.map(n => {
                                    const r = l.restant_par_nuit?.[n] ?? 0
                                    const juste = r < l.unites
                                    return (
                                        <li key={n} className={`flex flex-col rounded-xl border px-2 py-2 ${juste ? 'border-rg-rouge/40' : 'border-rg-encre/10'}`}>
                                            <span className="text-[13px] text-rg-ardoise">{d.court(n).charAt(0).toLocaleUpperCase() + d.court(n).slice(1)}</span>
                                            <span className={`mt-1 self-end font-geistmono text-[15px] tabular-nums ${juste ? 'text-red-700' : 'text-rg-encre'}`}>{r}</span>
                                        </li>
                                    )
                                })}
                            </ul>
                        </section>
                    )}
                </div>

                {/* Pied : prix et choix */}
                <div className="flex shrink-0 items-center justify-between gap-4 border-t border-rg-encre/10 px-5 py-4 lg:px-8">
                    <div className="min-w-0">
                        {journee ? (
                            <p className="text-[15px] text-rg-ardoise"><span className="font-semibold tabular-nums text-rg-encre">{m(Number(l.prix_journee) || 0)}</span> / {t('journée')}</p>
                        ) : (
                            <p className="text-[15px] text-rg-ardoise">
                                <span className="font-semibold tabular-nums text-rg-encre">{m(l.prix_nuit)}</span> / {t('nuit')}
                                {Number(l.prix_semaine) > 0 && <span className="block text-[14px] tabular-nums">{t('{p} la semaine', { p: m(Number(l.prix_semaine)) })}</span>}
                            </p>
                        )}
                        {nuits.length > 0 && l.dispo && (
                            <p className="text-[14px] tabular-nums text-rg-encre/65">
                                {t('{total} pour {duree}, {voyageurs}', {
                                    total: m(l.total),
                                    duree: journee ? accord(t, nuits.length, '1 journée', '{n} journées') : accord(t, nuits.length, '1 nuit', '{n} nuits'),
                                    voyageurs: accord(t, voyageurs, '1 voyageur', '{n} voyageurs'),
                                })}
                            </p>
                        )}
                        {nuits.length > 0 && !l.dispo && (
                            <p className={`text-[14px] font-semibold ${l.sansJournee ? 'text-rg-ardoise' : 'text-red-700'}`}>
                                {l.sansJournee ? t('Ne se loue pas à la journée')
                                    : l.tropCourt ? t('Séjour de {n} nuits minimum', { n: Number(l.nuits_min) })
                                        : minNuit === 0 ? t('Complet sur ces dates') : t('Pas assez d’appartements pour votre groupe sur ces dates')}
                            </p>
                        )}
                    </div>
                    <button type="button" onClick={onChoisir} disabled={!peutChoisir} className={BOUTON}>
                        {choisi ? <><Coche taille={16} />{t('Choisi')}</> : t('Choisir')}
                    </button>
                </div>
            </motion.div>

            {/* Galerie plein écran */}
            {plein !== null && photos[plein] && (
                <GaleriePleinEcran photos={photos} index={plein} onIndex={setPlein} onFermer={() => setPlein(null)}
                    alt={i => t('{type}, photo {n} sur {total}', { type: l.type, n: i + 1, total: photos.length })} />
            )}
        </div>
    )
}
