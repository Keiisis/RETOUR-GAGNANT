'use client'

// ══════════════════════════════════════════════════════════════
//  Séjours & navettes : choix des horaires de navette (départs) et fiche
//  des bus (Kevin, 03/12/2026).
//
//  Pour chaque jour, les départs du circuit en puces horaires, groupés en
//  « Aller » et « Retour » : « 07:00 · 12 places ». Au plus un aller et un
//  retour par jour (le serveur refuse le reste). Puce choisie : fond plein
//  ET coche (jamais la couleur seule). Complet : puce désactivée ; presque
//  complet (20 % ou moins) : écrit en toutes lettres. Chaque choix est
//  annoncé aux lecteurs d'écran avec les places restantes.
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { useTranslation } from '@/lib/translation'
import { LIBELLES_SENS, type Creneau, type SensDepart } from '@/lib/sejours'
import { Agrandir, Bus, Coche, Personnes } from '@/components/ui/pictos'
import { BOUTON_2, FOCUS, pictoEquipement, useDates } from './elements'
import GaleriePleinEcran from './GaleriePleinEcran'
import { accord, etatJourNavette, memeHoraire, type BusOffre, type DepartOffre, type NavetteOffre } from './outils-sejours'

const SENS: SensDepart[] = ['aller', 'retour']
const majuscule = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1)

interface Props {
    navette: NavetteOffre
    /** Jours où il faut choisir un horaire. */
    jours: string[]
    creneaux: Creneau[]
    voyageurs: number
    onChange: (c: Creneau[]) => void
}

export default function ChoixDeparts({ navette, jours, creneaux, voyageurs, onChange }: Props) {
    const { t } = useTranslation()
    const d = useDates()
    const [annonce, setAnnonce] = useState('')
    const [impossibles, setImpossibles] = useState<string[]>([])
    const deps = navette.departs ?? []
    const sensDe = (id: string) => deps.find(x => x.id === id)?.sens
    const choisi = (jour: string, id: string) => creneaux.some(c => c.jour === jour && c.depart_id === id)
    const libSens = (s: SensDepart) => t(LIBELLES_SENS[s])

    const basculer = (jour: string, dep: DepartOffre) => {
        const deja = choisi(jour, dep.id)
        // Un seul aller et un seul retour par jour : choisir remplace l'horaire du même sens.
        const autres = creneaux.filter(c => !(c.jour === jour && sensDe(c.depart_id) === dep.sens))
        onChange(deja ? autres : [...autres, { jour, depart_id: dep.id }])
        setImpossibles([])
        const reste = dep.places_restantes_par_jour[jour] ?? 0
        setAnnonce(deja
            ? t('{sens} de {heure} retiré pour le {date}.', { sens: libSens(dep.sens), heure: dep.heure, date: d.long(jour) })
            : accord(t, reste, '{sens} de {heure} choisi pour le {date} : 1 place restante.', '{sens} de {heure} choisi pour le {date} : {n} places restantes.', { sens: libSens(dep.sens), heure: dep.heure, date: d.long(jour) }))
    }

    const premierChoisi = jours.find(j => creneaux.some(c => c.jour === j))
    const meme = () => {
        const r = memeHoraire(navette, jours, creneaux, voyageurs)
        onChange(r.creneaux)
        setImpossibles(r.impossibles)
        setAnnonce(r.impossibles.length
            ? t('Horaire repris sauf le {dates}.', { dates: r.impossibles.map(d.long).join(', ') })
            : t('Même horaire appliqué à tous les jours.'))
    }

    return (
        <section aria-labelledby="titre-horaires" className="mt-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h3 id="titre-horaires" className="text-[18px] font-semibold text-rg-encre">{t('Vos horaires')}</h3>
                    <p className="mt-1 text-pretty text-[15px] text-rg-ardoise">{t('Au moins un trajet par jour : un aller, un retour, ou les deux.')}</p>
                </div>
                {jours.length > 1 && (
                    <button type="button" onClick={meme} disabled={!premierChoisi} className={BOUTON_2}
                        aria-describedby={premierChoisi ? undefined : 'aide-meme-horaire'}>
                        {t('Même horaire tous les jours')}
                    </button>
                )}
            </div>
            {jours.length > 1 && !premierChoisi && <p id="aide-meme-horaire" className="mt-2 text-[14px] text-rg-encre/65">{t('Choisissez d’abord l’horaire d’un jour.')}</p>}
            {impossibles.length > 0 && (
                <p className="mt-3 rounded-xl border border-rg-rouge/30 bg-rg-rouge/[0.05] px-4 py-3 text-[15px] text-rg-encre">
                    {t('Même horaire impossible le {dates} (départ absent ou complet) : choisissez un autre horaire ces jours-là.', { dates: impossibles.map(d.long).join(', ') })}
                </p>
            )}

            <ul className="mt-4 grid gap-3">
                {jours.map(jour => {
                    const manque = !creneaux.some(c => c.jour === jour)
                    return (
                        <li key={jour} data-jour-horaires={jour} className={`rounded-2xl border p-4 ${manque ? 'border-rg-encre/15' : 'border-rg-encre/30'}`}>
                            <p className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="text-[16px] font-semibold text-rg-encre">{majuscule(d.long(jour))}</span>
                                {manque && <span className="text-[14px] text-rg-encre/65">{t('Horaire à choisir')}</span>}
                            </p>
                            {SENS.map(sens => {
                                const duSens = deps.filter(x => x.sens === sens && x.places_restantes_par_jour?.[jour] !== undefined)
                                if (!duSens.length) return null
                                return (
                                    <div key={sens} role="group" aria-label={`${libSens(sens)}, ${d.long(jour)}`} className="mt-3">
                                        <p className="text-[13px] font-semibold text-rg-ardoise">{libSens(sens)}</p>
                                        <div className="mt-2 flex flex-wrap gap-2">
                                            {duSens.map(dep => {
                                                const actif = choisi(jour, dep.id)
                                                const reste = dep.places_restantes_par_jour[jour] ?? 0
                                                const capacite = dep.capacite_par_jour?.[jour]
                                                const e = etatJourNavette(reste, capacite)
                                                const pasAssez = reste < voyageurs
                                                const statut = e === 'complet' ? t('Complet') : pasAssez ? t('Pas assez pour {n}', { n: voyageurs }) : e === 'presque' ? t('Presque complet') : ''
                                                const places = accord(t, reste, '1 place', '{n} places')
                                                const ferme = (e === 'complet' || pasAssez) && !actif
                                                return (
                                                    <button key={dep.id} type="button" data-depart={dep.id} aria-pressed={actif} disabled={ferme}
                                                        aria-label={[`${libSens(sens)} ${dep.heure}`, places, statut, dep.point_depart].filter(Boolean).join(', ')}
                                                        onClick={() => basculer(jour, dep)}
                                                        className={`inline-flex min-h-11 min-w-11 items-center gap-2 whitespace-nowrap rounded-xl border px-3 text-[15px] transition-[background-color,border-color,transform] duration-150 active:scale-[0.97] disabled:cursor-not-allowed motion-reduce:transition-none motion-reduce:active:scale-100 ${actif ? 'border-rg-encre bg-rg-encre text-white' : ferme ? 'border-rg-encre/10 bg-rg-encre/[0.03] text-rg-encre/55' : 'border-rg-encre/20 bg-white text-rg-encre hover:border-rg-encre/60'} ${FOCUS}`}>
                                                        {actif && <Coche taille={15} />}
                                                        <span className="font-geistmono font-semibold tabular-nums">{dep.heure}</span>
                                                        <span aria-hidden className={actif ? 'text-white/70' : 'text-rg-encre/40'}>·</span>
                                                        <span className="tabular-nums">{e === 'complet' ? t('Complet') : places}</span>
                                                        {statut && e !== 'complet' && <span className={`text-[13px] font-semibold ${actif ? 'text-white' : pasAssez ? 'text-red-700' : 'text-rg-encre'}`}>{statut}</span>}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </div>
                                )
                            })}
                        </li>
                    )
                })}
            </ul>
            <p className="sr-only" role="status" aria-live="polite">{annonce}</p>
        </section>
    )
}

// ─── Fiche des bus : photos, équipements, places ──────────────

export function FichesBus({ bus }: { bus: BusOffre[] }) {
    const { t } = useTranslation()
    const [plein, setPlein] = useState<{ bus: BusOffre; index: number } | null>(null)
    const ouvreur = useRef<HTMLButtonElement | null>(null)
    const ouvert = useRef(false)
    useEffect(() => {
        if (!plein && ouvert.current) ouvreur.current?.focus()
        ouvert.current = !!plein
    }, [plein])
    if (!bus.length) return null

    return (
        <section aria-labelledby="titre-bus" className="mt-8">
            <h3 id="titre-bus" className="text-[18px] font-semibold text-rg-encre">{bus.length > 1 ? t('Vos bus') : t('Votre bus')}</h3>
            <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                {bus.map(b => (
                    <li key={b.id} className="overflow-hidden rounded-2xl border border-rg-encre/10 bg-white">
                        {/* Sans photo : pas de cadre vide, la fiche reste en texte. */}
                        {b.photos.length > 0 && (
                            <button type="button" onClick={e => { ouvreur.current = e.currentTarget; setPlein({ bus: b, index: 0 }) }}
                                aria-label={t('Voir les photos de {nom} en plein écran', { nom: b.nom })}
                                className={`group relative block aspect-[16/9] w-full overflow-hidden bg-rg-encre/[0.04] ${FOCUS} focus-visible:-outline-offset-4`}>
                                <Image src={b.photos[0]} alt="" fill unoptimized sizes="(min-width: 640px) 360px, 100vw" className="object-cover outline outline-1 -outline-offset-1 outline-rg-encre/10" />
                                <span className="absolute bottom-3 right-3 flex min-h-9 items-center gap-1.5 rounded-full bg-white/95 px-3 text-[14px] font-medium text-rg-encre">
                                    <Agrandir taille={14} />{b.photos.length > 1 ? t('{n} photos', { n: b.photos.length }) : t('Plein écran')}
                                </span>
                            </button>
                        )}
                        <div className="p-4">
                            <p className="flex items-baseline justify-between gap-3">
                                <span className="flex items-center gap-2 text-[16px] font-semibold text-rg-encre"><Bus taille={16} className="shrink-0 text-rg-ardoise" />{b.nom}</span>
                                <span className="flex items-center gap-1.5 text-[14px] tabular-nums text-rg-ardoise"><Personnes taille={15} />{accord(t, b.places, '1 place', '{n} places')}</span>
                            </p>
                            {b.description && <p className="mt-2 text-pretty text-[15px] text-rg-ardoise">{b.description}</p>}
                            {b.equipements.length > 0 && (
                                <ul className="mt-3 flex flex-wrap gap-2" aria-label={t('Équipements du bus')}>
                                    {b.equipements.map(e => {
                                        const P = pictoEquipement(e)
                                        return <li key={e} className="inline-flex items-center gap-1.5 rounded-full border border-rg-encre/10 px-3 py-1 text-[14px] text-rg-encre"><P taille={15} className="shrink-0 text-rg-ardoise" />{e}</li>
                                    })}
                                </ul>
                            )}
                        </div>
                    </li>
                ))}
            </ul>
            {plein && (
                <GaleriePleinEcran photos={plein.bus.photos} index={plein.index} onIndex={i => setPlein(p => (p ? { ...p, index: i } : p))}
                    onFermer={() => setPlein(null)} alt={i => t('{nom}, photo {n} sur {total}', { nom: plein.bus.nom, n: i + 1, total: plein.bus.photos.length })} />
            )}
        </section>
    )
}

/** Bus à montrer : ceux des départs choisis, sinon (circuit sans départ) tous ceux du circuit. */
export function busAMontrer(navette: NavetteOffre | undefined, creneaux: Creneau[]): BusOffre[] {
    if (!navette) return []
    const bus = navette.bus ?? []
    if (!navette.departs?.length) return bus
    const ids = new Set(creneaux.map(c => navette.departs?.find(d => d.id === c.depart_id)?.vehicule_id).filter(Boolean))
    return bus.filter(b => ids.has(b.id))
}
