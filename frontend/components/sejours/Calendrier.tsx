'use client'

// ══════════════════════════════════════════════════════════════
//  Calendrier de disponibilité (Séjours & navettes, 02/12/2026).
//
//  Semaines de la période de location seulement (les semaines entièrement
//  hors période ne sont pas dessinées). Une seule donnée par case (critique
//  du 03/12) : le prix, centré sous le numéro ; la disponibilité se lit à
//  l'état de la case (date barrée et grisée : complet ; point : 2 restants
//  ou moins, détaillé dans l'étiquette et l'infobulle). Plage arrivée →
//  départ comme sur Airbnb : premier clic = arrivée, second = départ, aperçu
//  au survol. Clavier : flèches, Début/Fin, Page préc./suiv., Entrée ou
//  Espace. Les jours indisponibles restent atteignables au clavier
//  (aria-disabled) pour ne pas casser la navigation.
// ══════════════════════════════════════════════════════════════

import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from '@/lib/translation'
import { PEU_RESTANTS, accord, decalerJour, moisDe, peuRestants, plageLibre, type Nuit } from './outils-sejours'
import { FOCUS, useDates } from './elements'

interface Props {
    debut: string
    fin: string
    nuits: Record<string, Nuit>
    du: string
    au: string
    /** false : dates fixées par les forfaits, calendrier en lecture seule. */
    modifiable: boolean
    onChoisir: (du: string, au: string) => void
    prixCourt: (n: number) => string
    prixLong: (n: number) => string
    deviseCourte: string
    /** « jours » : location à la journée, on coche des dates une à une (sans nuit). */
    mode?: 'plage' | 'jours'
    jours?: string[]
    onBasculerJour?: (jour: string) => void
    /** Séjour minimum : les départs trop proches de l'arrivée sont désactivés. */
    nuitsMin?: number
    /** Un logement est choisi : prix et places sont les siens, pas le plus bas de tous. */
    unLogement?: boolean
    /** Unités louées des logements montrés (point « peu de places » seulement s'il en manque). */
    stock?: number
}

export default function Calendrier({
    debut, fin, nuits, du, au, modifiable, onChoisir, prixCourt, prixLong, deviseCourte, mode = 'plage', jours = [], onBasculerJour, nuitsMin = 1,
    unLogement = false, stock = 0,
}: Props) {
    const { t } = useTranslation()
    const d = useDates()
    const mois = useMemo(() => moisDe(debut, fin), [debut, fin])
    const semaine = d.joursSemaine()
    const [survol, setSurvol] = useState('')
    const [actif, setActif] = useState((mode === 'jours' ? jours[0] : du) || debut)
    const grille = useRef<HTMLDivElement>(null)

    const parJour = mode === 'jours'
    const enCours = !parJour && !!du && !au
    const dansPeriode = (j: string) => j >= debut && j <= fin
    const nuitLibre = (j: string) => (nuits[j]?.restant ?? 0) > 0
    const assezLong = (j: string) => !enCours || decalerJour(du, Math.max(1, nuitsMin)) <= j
    const peutArriver = (j: string) => modifiable && j < fin && nuitLibre(j)
    const peutPartir = (j: string) => modifiable && enCours && j > du && assezLong(j) && plageLibre(nuits, du, j)
    // Pendant le choix du départ, les jours trop proches de l'arrivée (séjour minimum) sont désactivés, pas proposés comme nouvelle arrivée.
    const tropProche = (j: string) => enCours && j > du && !assezLong(j)
    const choisissable = (j: string) => dansPeriode(j) && (parJour ? j < fin && (nuitLibre(j) || jours.includes(j)) : !tropProche(j) && (peutPartir(j) || peutArriver(j)))

    // Plage affichée : la plage choisie, ou l'aperçu au survol pendant le choix du départ.
    const finAffichee = au || (enCours && survol && peutPartir(survol) ? survol : '')
    const dansPlage = (j: string) => !parJour && !!du && !!finAffichee && j > du && j < finAffichee

    const choisir = (j: string) => {
        if (!choisissable(j)) return
        if (parJour) onBasculerJour?.(j)
        else if (peutPartir(j)) onChoisir(du, j)
        else onChoisir(j, '')
        setActif(j)
    }

    const deplacer = (j: string) => {
        const cible = j < debut ? debut : j > fin ? fin : j
        setActif(cible)
        grille.current?.querySelector<HTMLButtonElement>(`[data-jour="${cible}"]`)?.focus()
    }

    const clavier = (e: KeyboardEvent, j: string) => {
        const pas: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, PageUp: -28, PageDown: 28 }
        if (e.key in pas) { e.preventDefault(); deplacer(decalerJour(j, pas[e.key])); return }
        const rang = (new Date(`${j}T00:00:00Z`).getUTCDay() + 6) % 7
        if (e.key === 'Home') { e.preventDefault(); deplacer(decalerJour(j, -rang)); return }
        if (e.key === 'End') { e.preventDefault(); deplacer(decalerJour(j, 6 - rang)); return }
        if (e.key === 'Escape' && enCours) { e.preventDefault(); setSurvol('') }
    }

    const focusable = dansPeriode(actif) ? actif : debut

    const departMin = enCours && nuitsMin > 1 ? decalerJour(du, nuitsMin) : ''
    const restants = (n: number) => unLogement
        ? accord(t, n, '1 appartement restant', '{n} appartements restants')
        : accord(t, n, '1 appartement libre', '{n} appartements libres')
    const etiquette = (j: string) => {
        const morceaux = [d.long(j)]
        if (parJour && jours.includes(j)) morceaux.push(t('journée choisie'))
        if (!parJour && j === du) morceaux.push(t('arrivée'))
        if (!parJour && j === au) morceaux.push(t('départ'))
        if (dansPlage(j)) morceaux.push(t('dans votre séjour'))
        if (enCours && j > du && !assezLong(j)) morceaux.push(t('trop tôt : {n} nuits minimum', { n: nuitsMin }))
        if (!dansPeriode(j)) morceaux.push(t('hors de la période'))
        else if (j === fin) morceaux.push(parJour ? t('hors de la période') : t('dernier départ possible'))
        else {
            const n = nuits[j]
            if (n && n.restant > 0) {
                morceaux.push(restants(n.restant))
                if (n.prixMin !== null) {
                    const prix = prixLong(n.prixMin)
                    morceaux.push(parJour
                        ? (unLogement ? t('{prix} la journée', { prix }) : t('dès {prix} la journée', { prix }))
                        : (unLogement ? t('{prix} la nuit', { prix }) : t('dès {prix} la nuit', { prix })))
                }
            } else morceaux.push(t('complet'))
        }
        return morceaux.join(', ')
    }

    const statut = parJour
        ? jours.length
            ? accord(t, jours.length, '1 journée choisie : {dates}.', '{n} journées choisies : {dates}.', { dates: jours.map(d.long).join(', ') })
            : t('Choisissez une ou plusieurs journées.')
        : !modifiable
            ? t('Les dates suivent le forfait choisi.')
            : enCours
                ? departMin
                    ? t('Arrivée le {date}. Séjour de {n} nuits minimum : départ à partir du {depart}.', { date: d.long(du), n: nuitsMin, depart: d.long(departMin) })
                    : t('Arrivée le {date}. Choisissez votre départ.', { date: d.long(du) })
                : du && au ? t('Du {du} au {au}.', { du: d.long(du), au: d.long(au) }) : t('Choisissez votre arrivée.')

    // Légende du point : seulement si une case le porte.
    const avecPoint = Object.entries(nuits).some(([j, n]) => j >= debut && j < fin && peuRestants(n.restant, stock))

    const prixLegende = parJour
        ? (unLogement ? t('Prix de la journée, en {devise}', { devise: deviseCourte }) : t('Prix de la journée le plus bas, en {devise}', { devise: deviseCourte }))
        : (unLogement ? t('Prix par nuit, en {devise}', { devise: deviseCourte }) : t('Prix par nuit le plus bas, en {devise}', { devise: deviseCourte }))

    return (
        <div>
            {/* Légende courte, au-dessus des mois. */}
            <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-rg-ardoise" aria-label={t('Légende du calendrier')}>
                <li>{prixLegende}</li>
                <li><span className="text-rg-encre/65 line-through decoration-1">12</span> {parJour ? t('complet ce jour-là') : t('nuit complète')}</li>
                {avecPoint && <li className="flex items-center gap-1.5"><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-700" />{t('{n} restants ou moins', { n: PEU_RESTANTS })}</li>}
            </ul>
            {/* Mois côte à côte dès que la colonne le permet (cases d'au moins 46 px : le prix tient sans troncature), sinon l'un sous l'autre. */}
            <div ref={grille} className="grid gap-x-8 gap-y-6 xl:grid-cols-2 xl:items-start" onMouseLeave={() => setSurvol('')}>
                {mois.map(m => (
                    <table key={m.cle} role="grid" aria-labelledby={`cal-${m.cle}`} className="w-full table-fixed border-separate border-spacing-y-1">
                        <caption id={`cal-${m.cle}`} className="mb-2 text-left text-[17px] font-semibold capitalize text-rg-encre">{d.mois(m.cle)}</caption>
                        <thead>
                            <tr>
                                {semaine.map(s => (
                                    <th key={s.long} scope="col" abbr={s.long} className="pb-1 text-center text-[13px] font-medium capitalize text-rg-encre/65">{s.court}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {m.semaines.map((sem, i) => (
                                <tr key={i}>
                                    {sem.map((j, k) => {
                                        if (!j) return <td key={k} />
                                        const periode = dansPeriode(j)
                                        const n = nuits[j]
                                        const vendable = periode && j < fin
                                        const complet = vendable && !nuitLibre(j)
                                        const peu = vendable && !complet && peuRestants(n?.restant ?? 0, stock)
                                        const borne = parJour ? jours.includes(j) : j === du || j === au
                                        const plage = dansPlage(j)
                                        const actifCase = choisissable(j)
                                        return (
                                            <td key={k} aria-selected={borne || plage} className={`p-0 ${plage ? 'bg-rg-vert/10' : ''}`}>
                                                <button
                                                    type="button"
                                                    data-jour={j}
                                                    tabIndex={j === focusable ? 0 : -1}
                                                    aria-disabled={!actifCase}
                                                    aria-label={etiquette(j)}
                                                    title={peu ? restants(n?.restant ?? 0) : undefined}
                                                    onClick={() => choisir(j)}
                                                    onMouseEnter={() => setSurvol(j)}
                                                    onFocus={() => { setActif(j); setSurvol(j) }}
                                                    onKeyDown={e => clavier(e, j)}
                                                    className={`relative flex h-14 w-full flex-col items-center justify-center gap-0.5 overflow-hidden rounded-xl px-0.5 transition-[background-color,color,transform] duration-150 ${FOCUS}
                                                        ${borne ? 'bg-rg-encre text-white' : periode ? 'text-rg-encre' : 'text-rg-encre/30'}
                                                        ${actifCase && !borne ? 'cursor-pointer hover:bg-rg-encre/[0.06] active:scale-95 motion-reduce:active:scale-100' : 'cursor-default'}`}
                                                >
                                                    <span className={`text-[15px] font-semibold leading-none tabular-nums ${complet ? (borne ? 'text-white/60' : 'text-rg-encre/45') + ' line-through decoration-1' : ''}`}>{Number(j.slice(8))}</span>
                                                    {vendable && !complet && n?.prixMin != null && (
                                                        <span data-prix className={`max-w-full whitespace-nowrap text-[11px] leading-none tabular-nums sm:text-[12px] ${borne ? 'text-white/85' : 'text-rg-ardoise'}`}>{prixCourt(n.prixMin)}</span>
                                                    )}
                                                    {peu && <span aria-hidden className={`absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ${borne ? 'bg-white' : 'bg-amber-700'}`} />}
                                                </button>
                                            </td>
                                        )
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ))}
            </div>
            <p className="mt-3 text-[15px] text-rg-encre" role="status" aria-live="polite">{statut}</p>
        </div>
    )
}
